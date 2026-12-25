// What the page of the branches says (#363).
import type { Lang } from '../../lib/lang';

const AR = {
  title: 'فروعنا',
  branches: 'الفروع',
  timeZone: 'ساعات الدوام بتوقيت دمشق',
  openNow: 'مفتوح الآن',
  closedNow: 'مغلق الآن',
  hours: 'ساعات الدوام',
  fromTo: (opens: string, closes: string) => `من ${opens} إلى ${closes}`,
  halves: { morning: 'صباحاً', noon: 'ظهراً', evening: 'مساءً', night: 'ليلاً' },
  everyDay: 'كل يوم',
  daysOff: (days: string) => `العطلة الأسبوعية، ${days}`,
  days: ['الأحد', 'الإثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'],
  and: '، ',
  mobile: 'هاتف محمول',
  landline: 'هاتف أرضي',
  directions: 'الاتجاهات',
  failed: 'تعذّر تحميل الفروع.',
  none: 'لا توجد فروع للعرض حالياً.',
  mapLoading: 'جارٍ التحميل…',
  mapFailed: 'تعذّر تحميل الخريطة.',
};
export type BranchWords = typeof AR;
const EN: BranchWords = {
  title: 'Our branches',
  branches: 'Branches',
  timeZone: 'All opening hours are in Damascus time',
  openNow: 'Open now',
  closedNow: 'Closed now',
  hours: 'Opening hours',
  fromTo: (opens, closes) => `${opens} to ${closes}`,
  halves: { morning: 'am', noon: 'noon', evening: 'pm', night: 'midnight' },
  everyDay: 'Every day',
  daysOff: (days) => `Closed on ${days}`,
  days: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
  and: ', ',
  mobile: 'Mobile',
  landline: 'Landline',
  directions: 'Get directions',
  failed: 'Could not load branches.',
  none: 'No branches to show.',
  mapLoading: 'Loading…',
  mapFailed: 'Map unavailable.',
};
export const BRANCHES: Record<Lang, BranchWords> = { ar: AR, en: EN };
