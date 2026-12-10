// Approved sidebar navigation and route definitions for #59 / #62 / #104.
// Branch manager: 9 sidebar items. Online manager: 10 sidebar items.
// Notifications (popover) and Profile / Sign out (account menu) live in the header.

export const menuItems = [
  { id: 'dashboard', slug: '', icon: 'dashboard', label: 'الرئيسية', labelEn: 'Home' },
  { id: 'products', slug: 'products', icon: 'products', label: 'إدارة المنتجات', labelEn: 'Products' },
  { id: 'order-fulfillment-tasks', slug: 'fulfillment-tasks', icon: 'orders', label: 'طلبات التجهيز', labelEn: 'Fulfillment Tasks' },
  { id: 'pos', slug: 'pos', icon: 'store', label: 'بيع حضوري', labelEn: 'Point of Sale' },
  { id: 'daily-log', slug: 'daily-log', icon: 'inventory', label: 'السجل اليومي', labelEn: 'Daily Log' },
  { id: 'expenses-vendors', slug: 'expenses-vendors', icon: 'receipt', label: 'المصاريف والدفعات', labelEn: 'Expenses & Payments' },
  { id: 'reports', slug: 'reports', icon: 'reports', label: 'التقارير والإحصائيات', labelEn: 'Reports & Statistics' },
  { id: 'marketing-scene', slug: 'marketing-scene', icon: 'sparkles', label: 'توليد المشهد التسويقي', labelEn: 'Marketing Scene' },
  { id: 'messages', slug: 'messages', icon: 'messages', label: 'الرسائل', labelEn: 'Messages' },
];

export const onlineManagerMenuItems = [
  { id: 'dashboard', slug: '', icon: 'dashboard', label: 'الرئيسية', labelEn: 'Home' },
  { id: 'products', slug: 'products', icon: 'products', label: 'إدارة المنتجات', labelEn: 'Products' },
  { id: 'online-orders', slug: 'orders', icon: 'orders', label: 'طلبات الزبائن', labelEn: 'Customer Orders' },
  { id: 'daily-log', slug: 'daily-log', icon: 'inventory', label: 'السجل اليومي', labelEn: 'Daily Log' },
  { id: 'expenses-vendors', slug: 'expenses-vendors', icon: 'receipt', label: 'المصاريف والدفعات', labelEn: 'Expenses & Payments' },
  { id: 'reports', slug: 'reports', icon: 'reports', label: 'التقارير والإحصائيات', labelEn: 'Reports & Statistics' },
  { id: 'marketing-scene', slug: 'marketing-scene', icon: 'sparkles', label: 'توليد المشهد التسويقي', labelEn: 'Marketing Scene' },
  { id: 'reviews', slug: 'reviews', icon: 'reviews', label: 'التقييمات والمراجعات', labelEn: 'Reviews & Ratings' },
  { id: 'coupons', slug: 'coupons', icon: 'receipt', label: 'الكوبونات', labelEn: 'Coupons' },
  { id: 'messages', slug: 'messages', icon: 'messages', label: 'الرسائل', labelEn: 'Messages' },
];

// PROTOTYPE ONLY (#244 variants B and C): shown after «طلبات الزبائن» while one is open.
export const PROTOTYPE_REQUESTS_MENU_ITEM = {
  id: 'special-requests',
  slug: 'special-requests',
  icon: 'specialRequests',
  label: 'الطلبات الخاصة والجملة',
  labelEn: 'Special & Wholesale',
};

export const STORE_ROUTES = [
  {
    id: 'dashboard',
    slug: '',
    roles: ['store-manager', 'online-manager'],
    labels: { ar: 'الرئيسية', en: 'Home' },
  },
  {
    id: 'products',
    slug: 'products',
    roles: ['store-manager', 'online-manager'],
    labels: { ar: 'إدارة المنتجات', en: 'Products' },
    defaultTab: 'catalog',
    tabsByRole: {
      'store-manager': ['catalog', 'inventory', 'transfers', 'requests'],
      'online-manager': ['catalog', 'inventory', 'transfers', 'review-requests', 'my-requests'],
    },
  },
  {
    id: 'order-fulfillment-tasks',
    slug: 'fulfillment-tasks',
    roles: ['store-manager'],
    labels: { ar: 'طلبات التجهيز', en: 'Fulfillment Tasks' },
  },
  {
    id: 'pos',
    slug: 'pos',
    roles: ['store-manager'],
    labels: { ar: 'بيع حضوري', en: 'Point of Sale' },
  },
  {
    id: 'returns',
    slug: 'returns',
    roles: ['store-manager'],
    labels: { ar: 'الإرجاعات والتالف', en: 'Returns & Damaged' },
  },
  {
    id: 'online-orders',
    slug: 'orders',
    roles: ['online-manager'],
    labels: { ar: 'طلبات الزبائن', en: 'Customer Orders' },
    defaultTab: 'orders',
    tabsByRole: {
      'online-manager': ['orders', 'returns'],
    },
  },
  {
    id: 'daily-log',
    slug: 'daily-log',
    roles: ['store-manager', 'online-manager'],
    labels: { ar: 'السجل اليومي', en: 'Daily Log' },
  },
  {
    id: 'expenses-vendors',
    slug: 'expenses-vendors',
    roles: ['store-manager', 'online-manager'],
    labels: { ar: 'المصاريف والدفعات', en: 'Expenses & Payments' },
  },
  {
    id: 'reports',
    slug: 'reports',
    roles: ['store-manager', 'online-manager'],
    labels: { ar: 'التقارير والإحصائيات', en: 'Reports & Statistics' },
    defaultTab: 'sales',
    tabsByRole: {
      'store-manager': ['sales', 'treasury', 'settlements'],
      'online-manager': ['sales', 'treasury', 'settlements'],
    },
  },
  {
    id: 'marketing-scene',
    slug: 'marketing-scene',
    roles: ['store-manager', 'online-manager'],
    labels: { ar: 'توليد المشهد التسويقي', en: 'Marketing Scene' },
  },
  {
    id: 'reviews',
    slug: 'reviews',
    roles: ['online-manager'],
    labels: { ar: 'التقييمات والمراجعات', en: 'Reviews & Ratings' },
  },
  {
    id: 'coupons',
    slug: 'coupons',
    roles: ['online-manager'],
    labels: { ar: 'الكوبونات', en: 'Coupons' },
  },
  {
    id: 'messages',
    slug: 'messages',
    roles: ['store-manager', 'online-manager'],
    tabsByRole: {
      'store-manager': ['internal'],
      // PROTOTYPE ONLY (#244): 'requests' is variant A's tab.
      'online-manager': ['internal', 'support', 'requests'],
    },
    defaultTab: 'internal',
    labels: { ar: 'الرسائل', en: 'Messages' },
  },
  // PROTOTYPE ONLY (#244 variants B and C). Online manager only: branch managers get 403 (#60).
  {
    id: 'special-requests',
    slug: 'special-requests',
    roles: ['online-manager'],
    labels: { ar: 'الطلبات الخاصة والجملة', en: 'Special & Wholesale Requests' },
  },
  {
    id: 'profile',
    slug: 'profile',
    roles: ['store-manager', 'online-manager'],
    labels: { ar: 'الملف الشخصي', en: 'Profile' },
  },
];

// Known routes belonging to Admin only — must resolve as 403 (not 404).
export const STORE_FORBIDDEN_SLUGS = [
  'users',
  'stores',
  'warehouse-stock',
  'warehouse-fulfillment',
  'finance',
  'analytics',
];

export function getStoreLegacyAliases(isOnlineManager) {
  return {
    'my-requests': { routeId: 'products', tab: isOnlineManager ? 'my-requests' : 'requests' },
    inventory: { routeId: 'products', tab: 'inventory' },
    'stock-transfers': { routeId: 'products', tab: 'transfers' },
    'online-transfers': { routeId: 'products', tab: 'transfers' },
    'product-requests': { routeId: 'products', tab: isOnlineManager ? 'review-requests' : 'requests' },
    'online-sources': { routeId: 'products', tab: 'catalog' },
    'order-fulfillment-tasks': { routeId: 'order-fulfillment-tasks' },
    'return-followups': { routeId: 'online-orders', tab: 'returns' },
    'financial-reports': { routeId: 'reports', tab: 'sales' },
    settlements: { routeId: 'reports', tab: 'settlements' },
  };
}
