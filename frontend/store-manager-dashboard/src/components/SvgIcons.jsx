/**
 * Damascene Art — Icon System
 * Now unified to use 'lucide-react' as requested, maintaining the custom stroke weight.
 * Usage: <Icon name="dashboard" size={20} />
 */

import React from 'react';
import { 
  LayoutDashboard, 
  Package, 
  Home, 
  ShoppingCart, 
  BarChart2, 
  Star, 
  Bell, 
  Settings, 
  MessageSquare,
  ChevronRight,
  ChevronLeft,
  Menu,
  X,
  Edit,
  Trash2,
  Eye,
  Check,
  RotateCcw,
  User,
  DollarSign,
  Box,
  Users,
  TrendingUp,
  Globe,
  Store,
  Truck,
  AlertTriangle,
  Image as ImageIcon,
  Plus,
  XCircle,
  FileText,
  Pencil,
  Sparkles,
  ReceiptText,
  PackagePlus,
} from 'lucide-react';

const iconsMap = {
  dashboard: LayoutDashboard,
  products: Package,
  inventory: Home,
  orders: ShoppingCart,
  reports: BarChart2,
  reviews: Star,
  notifications: Bell,
  settings: Settings,
  messages: MessageSquare,
  bell: Bell,
  chevronRight: ChevronRight,
  chevronLeft: ChevronLeft,
  menu: Menu,
  close: X,
  edit: Edit,
  trash: Trash2,
  eye: Eye,
  check: Check,
  x: X,
  reply: RotateCcw,
  warning: AlertTriangle,
  image: ImageIcon,
  plus: Plus,
  user: User,
  dollar: DollarSign,
  box: Box,
  users: Users,
  trendUp: TrendingUp,
  globe: Globe,
  store: Store,
  truck: Truck,
  xCircle: XCircle,
  fileText: FileText,
  pencil: Pencil,
  sparkles: Sparkles,
  receipt: ReceiptText,
  specialRequests: PackagePlus,
};

export function Icon({ name, size = 18, className = '', style = {}, 'aria-hidden': ariaHidden = true }) {
  const IconComponent = iconsMap[name];
  if (!IconComponent) return null;

  return (
    <span
      className={`icon-wrapper ${className}`}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        width: size,
        height: size,
        flexShrink: 0,
        ...style
      }}
      aria-hidden={ariaHidden}
    >
      <IconComponent size={size} strokeWidth={1.8} />
    </span>
  );
}

export default Icon;
