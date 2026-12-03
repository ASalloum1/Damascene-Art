import {
  LayoutDashboard,
  Users,
  Store,
  Package,
  ClipboardList,
  Warehouse,
  Truck,
  ShoppingCart,
  PackageCheck,
  DollarSign,
  BarChart2,
  MessageSquare,
  Bell,
  Star,
  UserCircle,
  TicketPercent,
  Sparkles,
  ReceiptText,
  WalletCards,
} from 'lucide-react';

// Navigation items for the admin sidebar
// 13 items matching the spec exactly, all Arabic labels
export const NAV_ITEMS = [
  {
    id: 'dashboard',
    label: 'لوحة التحكم',
    icon: LayoutDashboard,
  },
  {
    id: 'users',
    label: 'إدارة المستخدمين',
    icon: Users,
  },
  {
    id: 'stores',
    label: 'إدارة المتاجر',
    icon: Store,
  },
  {
    id: 'products',
    label: 'إدارة المنتجات',
    icon: Package,
  },
  {
    id: 'product-requests',
    label: 'طلبات المنتجات',
    icon: ClipboardList,
  },
  {
    id: 'warehouse-stock',
    label: 'منح مخزون المستودع',
    icon: Warehouse,
  },
  {
    id: 'stock-transfers',
    label: 'تحويلات البضاعة',
    icon: Truck,
  },
  {
    id: 'orders',
    label: 'إدارة الطلبات',
    icon: ShoppingCart,
  },
  {
    id: 'warehouse-fulfillment',
    label: 'تجهيز حصص المستودع',
    icon: PackageCheck,
  },
  {
    id: 'finance',
    label: 'الإدارة المالية',
    icon: DollarSign,
  },
  {
    id: 'expenses-vendors',
    label: 'مراجعة المصروفات والتجار',
    icon: ReceiptText,
  },
  {
    id: 'branch-settlements',
    label: 'تسويات الفروع',
    icon: ReceiptText,
  },
  {
    id: 'financial-reports',
    label: 'المبيعات والخزينة',
    icon: ReceiptText,
  },
  {
    id: 'treasury-management',
    label: 'إدارة الخزائن',
    icon: WalletCards,
  },
  {
    id: 'analytics',
    label: 'التقارير والتحليلات',
    icon: BarChart2,
  },
  {
    id: 'messages',
    label: 'الرسائل والطلبات',
    icon: MessageSquare,
    badge: 'messages',
  },
  {
    id: 'notifications',
    label: 'إدارة الإشعارات',
    icon: Bell,
    badge: 'notifications',
  },
  {
    id: 'reviews',
    label: 'إدارة التقييمات',
    icon: Star,
    badge: 'reviews',
  },
  {
    id: 'profile',
    label: 'الملف الشخصي',
    icon: UserCircle,
  },
  {
    id: 'coupons',
    label: 'إدارة الكوبونات',
    icon: TicketPercent,
  },
  {
    id: 'marketing-scene',
    label: 'مشهد تسويقي',
    icon: Sparkles,
  },
];
