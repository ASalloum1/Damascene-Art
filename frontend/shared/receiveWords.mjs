import { countWords } from './countWords.mjs';

/** The press that confirms an order's pieces as they were sent: it names the number that it records (ADR 0064). */
export function receiveWords(quantity) {
  if (!(quantity > 1)) return ['تأكيد الاستلام', 'Confirm receipt'];
  return [`تأكيد استلام ${countWords('piece', quantity, 'ar', { afterPreposition: true })}`, `Confirm receipt of ${countWords('piece', quantity, 'en')}`];
}

/** The other press, for several pieces: it asks how many came. */
export const FEWER_ARRIVED = ['وصل أقل', 'Fewer arrived'];
