import type { Lang } from '../../lib/lang';

/** A received order and the rating of the store's service. */
export const RATE = {
  ar: { ask: 'قيّم تعاملك مع المتجر', yours: 'تقييمك للمتجر', states: { published: 'منشور', pending: 'بانتظار المراجعة', hidden: 'مخفي' } as Record<string, string> },
  en: { ask: 'Rate the store', yours: 'Your store rating', states: { published: 'Published', pending: 'Waiting for review', hidden: 'Hidden' } as Record<string, string> },
} satisfies Record<Lang, unknown>;
