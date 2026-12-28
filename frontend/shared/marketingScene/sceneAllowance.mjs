// What a staff member reads before paying for a picture (#404). The numbers come from the server's own limiter.
import { countWords } from '../countWords.mjs';
import { dateTimeText } from '../staffDateTime.mjs';

/** Whether the server would refuse the next picture for the day's limit. A page left open overnight is not held back. */
export function isSpent(allowance, now = Date.now()) {
  return allowance?.remaining === 0 && !(Date.parse(allowance.resets_at) <= now);
}

/** That a picture costs, then how many are left. Without the numbers it still says that it costs. */
export function costLines(allowance, english) {
  const costs = english
    ? 'Each generation costs the store, even if the result is not used.'
    : 'كل توليد يكلّف المتجر، حتى إن لم تُستخدم النتيجة.';
  const { remaining, daily_limit: limit } = allowance ?? {};
  if (!Number.isFinite(remaining) || !Number.isFinite(limit)) return [costs];
  return [costs, english ? `You have ${remaining} of ${limit} left for 24 hours.` : `بقي لك ${remaining} من ${limit} خلال 24 ساعة.`];
}

/** Why the button is off once the day's pictures are used, and when it comes back. */
export function spentText(allowance, english) {
  const limit = allowance.daily_limit;
  const again = allowance.resets_at ? dateTimeText(allowance.resets_at, english) : '';
  if (english) return `You have used your ${countWords('scene', limit, 'en')} for 24 hours.${again ? ` You can generate again from ${again}.` : ''}`;
  return `استعملت حدّك لـ 24 ساعة: ${countWords('scene', limit)}.${again ? ` يمكنك التوليد من جديد ابتداءً من ${again}.` : ''}`;
}
