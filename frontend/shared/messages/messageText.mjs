// What the three lists of the messages page say about a conversation, and how a talk is split into days.
import { dayHeadingText, dateTimeText, fullDateText, siteParts, timeText } from '../staffDateTime.mjs';

export const dayKey = (value) => {
  const parts = siteParts(value);
  return parts ? `${parts.year}-${parts.month}-${parts.day}` : '';
};

/** The hour of a message of today, the date of an older one. */
export function rowTimeText(value, english, now = new Date()) {
  if (!value) return '';
  return dayKey(value) === dayKey(now) ? timeText(value, english) : fullDateText(value);
}

export const exactTimeText = (value, english) => (value ? dateTimeText(value, english) : undefined);

/** «اليوم», «أمس», or the day with its name, and its year once that is another one. */
export function dayText(value, english, now = new Date()) {
  const key = dayKey(value);
  if (key === dayKey(now)) return english ? 'Today' : 'اليوم';
  if (key === dayKey(now.getTime() - 24 * 60 * 60 * 1000)) return english ? 'Yesterday' : 'أمس';
  const year = siteParts(value)?.year;
  return year === siteParts(now)?.year ? dayHeadingText(value, english) : `${dayHeadingText(value, english)} ${year}`;
}

// Messages that one person sends within this time stand together under one name and hour.
const TOGETHER = 5 * 60 * 1000;

/**
 * The talk by days, and in a day by who speaks.
 * @returns {Array<{ key: string, title: string, turns: Array<{ key: number, messages: object[] }> }>}
 */
export function talkByDay(messages, english, now = new Date()) {
  const days = [];
  for (const message of messages) {
    const key = dayKey(message.created_at);
    if (days.at(-1)?.key !== key) days.push({ key, title: dayText(message.created_at, english, now), turns: [] });
    const { turns } = days.at(-1);
    const last = turns.at(-1)?.messages.at(-1);
    const same = last && last.sender_user_id === message.sender_user_id
      && new Date(message.created_at) - new Date(last.created_at) < TOGETHER;
    if (same) turns.at(-1).messages.push(message);
    else turns.push({ key: message.id, messages: [message] });
  }
  return days;
}

/** The last thing that was said, as one line; a photo without words says so. */
export function lastWords(message, english) {
  if (!message) return english ? 'No messages yet' : 'لا توجد رسائل بعد';
  return message.body || (english ? 'Photo' : 'صورة');
}
