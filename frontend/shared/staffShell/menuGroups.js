import {
  BarChart2, ClipboardList, FolderTree, LayoutDashboard, MessageSquare, Package, PackageCheck, PackagePlus, ReceiptText,
  ShoppingBag, ShoppingCart, Sparkles, Star, Store, TicketPercent, Users, WalletCards,
} from 'lucide-react';

/* The side menu follows the work (#404): what comes in every hour stands first, what is set up once stands last.
   The words of the entries are the owner's (#59) and stay with each app's own list. */
const GROUPS = [
  { id: 'home', pages: ['dashboard'] },
  { id: 'sales', ar: 'البيع', en: 'Sales', pages: ['pos', 'order-fulfillment-tasks', 'orders', 'online-orders', 'special-requests', 'messages', 'reviews'] },
  { id: 'products', ar: 'المنتجات', en: 'Products', pages: ['products', 'categories', 'coupons', 'marketing-scene'] },
  { id: 'money', ar: 'المال', en: 'Money', pages: ['daily-log', 'expenses-vendors', 'treasury-management', 'reports'] },
  { id: 'administration', ar: 'الإدارة', en: 'Administration', pages: ['stores', 'users'] },
];

/* One picture for one place, the same for the three roles. */
export const PAGE_ICONS = {
  dashboard: LayoutDashboard,
  pos: Store,
  'order-fulfillment-tasks': PackageCheck,
  orders: ShoppingCart,
  'online-orders': ShoppingCart,
  'special-requests': PackagePlus,
  messages: MessageSquare,
  reviews: Star,
  products: Package,
  categories: FolderTree,
  coupons: TicketPercent,
  'marketing-scene': Sparkles,
  'daily-log': ClipboardList,
  'expenses-vendors': ReceiptText,
  'treasury-management': WalletCards,
  reports: BarChart2,
  stores: ShoppingBag,
  users: Users,
};

/** One role's entries in their groups. An entry that no group names stands at the end, so it is never lost. */
export function groupMenu(items) {
  const left = new Map(items.map((item) => [item.id, item]));
  const groups = GROUPS.map(({ pages, ...group }) => ({
    ...group,
    items: pages.flatMap((id) => {
      const item = left.get(id);
      left.delete(id);
      return item ? [item] : [];
    }),
  })).filter((group) => group.items.length > 0);
  return left.size > 0 ? [...groups, { id: 'more', items: [...left.values()] }] : groups;
}
