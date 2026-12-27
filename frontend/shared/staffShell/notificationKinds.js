import { Bell, CircleAlert, MessageSquare, ShoppingBag, UserRound, Wallet } from 'lucide-react';

/** The kinds of notification, with the sign and the name of each. The server knows the same ones (NotificationIndex). */
export const KINDS = {
  order: [ShoppingBag, 'الطلبات', 'Orders'],
  alert: [CircleAlert, 'التنبيهات', 'Alerts'],
  message: [MessageSquare, 'الرسائل', 'Messages'],
  financial: [Wallet, 'المالية', 'Finance'],
  user: [UserRound, 'المستخدمون', 'Users'],
  other: [Bell, 'أخرى', 'Other'],
};

export const kindOf = (notification) => (Object.hasOwn(KINDS, notification.type) ? notification.type : 'other');
