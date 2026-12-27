// What the three homes say, worked out from the dashboard payload: the groups of work with their true counts, how long
// a thing has waited, the sum of the till, and today against the same day last week. No markup here.
import { countWords } from '../countWords.mjs';
import { formatMoney, formatSignedMoney, toCents } from '../dailyWorkbenchHelpers.mjs';
import { branchDueCents } from '../reports/receivablesModel.js';
import { siteParts, weekdayText } from '../staffDateTime.mjs';

/**
 * The kinds of work of each home, in the order in which they are done. `page` is where the whole list stands.
 * A kind with `orders` waits by the order: its products stand under one number, and the count of that name says how many orders.
 * What the online store owes the branches is not a group: its card on the same page has the amounts and the button.
 */
export const WORK_KINDS = {
  branch: [
    { key: 'order_allocations_awaiting_handoff', orders: 'orders_awaiting_handoff', page: ['order-fulfillment-tasks', { status: 'reserved' }], ar: 'للتجهيز والتسليم للأونلاين', en: 'To prepare for Online', chip: ['للتجهيز', 'To prepare'] },
    { key: 'branch_settlements_awaiting_receipt', page: ['settlements'], ar: 'دفعات مالية للعدّ والاستلام', en: 'Payments to count', chip: ['دفعات', 'Payments'] },
    { key: 'incoming_transfers_awaiting_receipt', page: ['stock-transfers'], ar: 'تحويلات قادمة للاستلام', en: 'Transfers to receive', chip: ['تحويلات قادمة', 'Incoming'] },
    { key: 'outgoing_transfers_awaiting_dispatch', page: ['stock-transfers'], ar: 'تحويلات للإرسال', en: 'Transfers to send', chip: ['تحويلات للإرسال', 'To send'] },
    { key: 'transfer_shortages_to_follow_up', page: ['stock-transfers'], ar: 'فروقات في التحويلات', en: 'Transfer differences', chip: ['فروقات تحويلات', 'Transfer differences'] },
  ],
  online: [
    { key: 'order_shortages_awaiting_decision', page: ['online-orders', { status: 'shortage' }], urgent: true, ar: 'نقص يوقف طلبات', en: 'Shortages holding orders', chip: ['نقص', 'Shortages'] },
    { key: 'orders_ready_to_ship', page: ['online-orders', { status: 'ready' }], ar: 'جاهز للشحن', en: 'Ready to ship', chip: ['جاهز للشحن', 'Ready to ship'] },
    { key: 'incoming_allocations_awaiting_receipt', orders: 'orders_awaiting_receipt', page: ['online-orders', { status: 'in_transit' }], ar: 'وارد للاستلام', en: 'Arriving, to receive', chip: ['وارد', 'Arriving'] },
    { key: 'product_requests_awaiting_review', page: ['product-requests'], ar: 'طلبات منتجات للمراجعة', en: 'Product requests to review', chip: ['مراجعة', 'To review'] },
  ],
  admin: [
    { key: 'transfer_differences_awaiting_review', page: ['stock-transfers'], urgent: true, ar: 'فروقات في التحويلات', en: 'Transfer differences', chip: ['فروقات تحويلات', 'Transfer differences'] },
    { key: 'settlements_with_shortfalls', page: ['branch-settlements'], urgent: true, ar: 'نقص في دفعات التسديد', en: 'Short payments', chip: ['نقص دفعات', 'Short payments'] },
    { key: 'cash_count_discrepancies', page: ['treasury-management'], urgent: true, ar: 'فروقات في عدّ الخزائن', en: 'Cash count differences', chip: ['فروقات عدّ', 'Count differences'] },
    { key: 'warehouse_allocations_awaiting_handoff', orders: 'warehouse_orders_awaiting_handoff', page: ['warehouse-fulfillment', { status: 'reserved' }], ar: 'للتسليم من المستودع للأونلاين', en: 'To hand over from the warehouse', chip: ['تجهيز المستودع', 'Warehouse'] },
    { key: 'product_requests_awaiting_review', page: ['product-requests'], ar: 'طلبات منتجات للمراجعة', en: 'Product requests to review', chip: ['طلبات منتجات', 'Product requests'] },
  ],
};

// A warehouse row's own number means nothing to its reader; the order's does.
export const orderOf = (task) => task.action_payload?.order_ref ?? task.ref;

/** One thing to do of a kind: an order, whatever the number of its products, or a task of its own. */
const thingOf = (kind) => (kind.orders ? orderOf : (task) => task.id);

/** How many things to do these tasks are. */
export const thingsIn = (kind, tasks) => new Set(tasks.map(thingOf(kind))).size;

/** Every kind of work of a home. `total` is what waits in all; `tasks` are the few that the server sent, and `more` the rest. */
export function workGroups(role, workbench) {
  const tasks = workbench?.tasks ?? [];
  const counts = workbench?.counts ?? {};
  return WORK_KINDS[role].map((kind) => {
    const listed = tasks.filter((task) => task.key === kind.key);
    const shown = thingsIn(kind, listed);
    const total = Math.max(Number(counts[kind.orders ?? kind.key]) || 0, shown);
    return { ...kind, tasks: listed, total, more: total - shown };
  });
}

/**
 * The rows of a group with what was finished here, each in the place where it stood. `finished` items are those of
 * `useHomeWork`; an item that the server lists again is one of its rows like the others.
 *
 * @returns {Array<{ task: object, at: number, done?: true, kept?: boolean, canUndo?: boolean }>}
 */
export function withFinished(group, workbench, finished) {
  const rows = group.tasks.map((task) => ({ task }));
  const mine = finished.filter(({ task }) => task.key === group.key).sort((a, b) => a.at - b.at);
  for (const { task, at, seen, released, kept, undoneIn } of mine) {
    const listed = rows.findIndex((row) => row.task.id === task.id);
    const put = (row) => rows.splice(Math.min(at, rows.length), 0, { task, ...row });
    if (undoneIn) {
      // It waits again. Until the server's next answer lists it, its row stays where it is.
      if (listed < 0 && undoneIn === workbench) put({});
      continue;
    }
    if (listed >= 0 && seen !== workbench) continue; // something is left to do
    if (listed >= 0) rows.splice(listed, 1);
    if (kept) put({ done: true, kept, canUndo: seen === workbench || (workbench.handed_over ?? []).includes(task.item_id) });
    else if (!released) put({ done: true });
  }
  return rows.map((row, at) => ({ ...row, at }));
}

/** The rows of a group as they are drawn: the products of one order together, every other row alone. */
export function blocksOf(group) {
  const thing = thingOf(group);
  const blocks = new Map();
  for (const row of group.rows) {
    const id = thing(row.task);
    blocks.set(id, [...(blocks.get(id) ?? []), row]);
  }
  return [...blocks].map(([id, rows]) => ({ id, rows }));
}

export const totalOf = (groups) => groups.reduce((sum, group) => sum + group.total, 0);

/** The moment since which the oldest shown thing waits, or null. Every group starts with its oldest. */
export function oldestSince(groups) {
  const moments = groups.flatMap((group) => group.tasks.map((task) => task.since)).filter(Boolean);
  return moments.length ? moments.reduce((a, b) => (new Date(a) < new Date(b) ? a : b)) : null;
}

const MINUTE = 60_000;
const AGE_STEPS = [['day', 24 * 60 * MINUTE], ['hour', 60 * MINUTE], ['minute', MINUTE]];

/** «منذ ساعتين» / "2 hours ago", and `late` once it waited a whole day. */
export function ageOf(since, now, lang) {
  const waited = since ? new Date(now) - new Date(since) : NaN;
  if (Number.isNaN(waited)) return null;
  const [unit, size] = AGE_STEPS.find(([, step]) => waited >= step) ?? [];
  const late = waited >= AGE_STEPS[0][1];
  if (!unit) return { text: lang === 'en' ? 'Just now' : 'الآن', late, fresh: true };
  const words = countWords(unit, Math.floor(waited / size), lang, { afterPreposition: true });
  return { text: lang === 'en' ? `${words} ago` : `منذ ${words.replace(/ واحدة?$/, '')}`, late };
}

const TILL_LINES = {
  branch: [
    ['opening', 'opening_balance', 1, 'رصيد أول اليوم', 'Opening balance'],
    ['sales', 'pos_sales', 1, 'مبيعات الفرع', 'Branch sales'],
    ['otherIn', 'other_branch_inflows', 1, 'مقبوضات أخرى', 'Other cash in'],
    ['fromOnline', 'online_settlements_received', 1, 'وصل من الأونلاين', 'Received from Online'],
    ['returns', 'pos_returns', -1, 'مرتجعات الفرع', 'Branch returns'],
    ['onlineReturns', 'online_returns_paid', -1, 'مرتجعات طلبات الأونلاين', 'Online order returns'],
    ['expenses', 'operating_expenses', -1, 'مصاريف', 'Expenses'],
    ['otherOut', 'other_branch_outflows', -1, 'مدفوعات أخرى', 'Other cash out'],
    ['management', 'net_management_impact', 1, 'حركات الإدارة', 'Management movements'],
  ],
  online: [
    ['opening', 'opening_balance', 1, 'رصيد أول اليوم', 'Opening balance'],
    ['sales', 'recorded_cash_inflows', 1, 'مقبوضات نقدية', 'Cash received'],
    ['returns', 'direct_shipping_refunds', -1, 'مرتجعات الطلبات', 'Order refunds'],
    ['toBranches', 'paid_to_branches_today', -1, 'مدفوع للفروع', 'Paid to branches'],
    ['expenses', 'operating_expenses', -1, 'مصاريف', 'Expenses'],
    ['otherOut', 'other_non_settlement_outflows', -1, 'مدفوعات أخرى', 'Other cash out'],
    ['management', 'net_management_impact', 1, 'حركات الإدارة', 'Management movements'],
  ],
};
const ALWAYS = new Set(['opening', 'sales']);

/**
 * The till as one sum: signed lines in cents that add up to `total`. A line of nothing stays out, except the two that
 * start the day. Money of a kind this list does not know is a line of its own, so the sum is right whatever the server adds.
 */
export function tillSum(site, lang) {
  const treasury = site?.treasury ?? {};
  const total = toCents(treasury.calculated_balance);
  if (total === null) return { total: null, lines: [] };
  const lines = TILL_LINES[site.kind === 'online' ? 'online' : 'branch'].map(([key, field, sign, ar, en]) => ({
    key, label: lang === 'en' ? en : ar, cents: sign * (toCents(treasury[field]) ?? 0) || 0,
  }));
  const rest = total - lines.reduce((sum, line) => sum + line.cents, 0);
  if (rest !== 0) lines.push({ key: 'rest', label: lang === 'en' ? 'Other movements' : 'حركات أخرى', cents: rest });
  return { total, lines: lines.filter((line) => line.cents !== 0 || ALWAYS.has(line.key)) };
}

/** The admin's table of stores: each column adds up to the figure of the same name over it. */
export function storeRows(sites) {
  return sites.map((site) => {
    const treasury = site.treasury ?? {};
    const online = site.kind === 'online';
    return {
      site,
      sales: toCents(online ? site.sales?.net_sales : treasury.net_pos_sales ?? site.sales?.today_sales) ?? 0,
      refunds: online
        ? toCents(treasury.direct_shipping_refunds) ?? 0
        : (toCents(treasury.online_returns_paid) ?? 0) + (toCents(treasury.pos_returns) ?? 0),
      till: toCents(treasury.calculated_balance),
      due: branchDueCents(site.receivables),
      underReview: toCents(site.receivables?.under_review_amount) ?? 0,
    };
  });
}

/** A count that found the till right. Later sales do not make it wrong. */
export const countedRight = ({ cash_count_status: count }) => count?.state === 'matched' || (count?.state === 'stale' && Number(count.variance_at_count) === 0);

export const sumOf = (rows, field) => rows.reduce((sum, row) => sum + (row[field] ?? 0), 0);

/** Cents as the staff write money. */
export const centsText = (cents) => (cents === null ? '—' : formatMoney(cents / 100));
export const signedCentsText = (cents) => formatSignedMoney(cents / 100);

/** Today's sales against the same day last week at the same hour: `change` is a whole percent, or null when it would say nothing. */
export function paceOf(pace, lang) {
  if (!pace) return null;
  const today = toCents(pace.today_amount) ?? 0;
  const then = toCents(pace.last_week_same_time) ?? 0;
  const wholeDay = toCents(pace.last_week_amount) ?? 0;
  const english = lang === 'en';
  const weekday = weekdayText(pace.last_week_date, english);
  const lastDay = english ? `Last ${weekday}` : `${weekday} الماضي`;
  const percent = then > 0 ? Math.round(((today - then) / then) * 100) : null;
  let text;
  if (then > 0) text = english ? `${lastDay} by this hour: ${centsText(then)}` : `${lastDay} حتى هذه الساعة: ${centsText(then)}`;
  else if (wholeDay > 0) text = english ? `${lastDay} had no sales by this hour` : `لم تكن هناك مبيعات ${lastDay} حتى هذه الساعة`;
  else text = english ? `No sales ${lastDay.toLowerCase()} to compare with` : `لا مبيعات ${lastDay} للمقارنة`;
  return { today, then, wholeDay, lastDay, percent, comparable: wholeDay > 0, text };
}

/** The hours the line shows and its points: x and y from 0 to 1, y upwards, time from the left. Null when there is nothing to draw. */
export function paceLine(pace, asOf, timeZone) {
  const today = (pace?.today_hours ?? []).map((value) => toCents(value) ?? 0);
  const then = (pace?.last_week_hours ?? []).map((value) => toCents(value) ?? 0);
  const parts = siteParts(asOf, timeZone);
  if (!parts || then.length < 24) return null;
  const now = Number(parts.hour) + Number(parts.minute) / 60;
  const moves = (hours) => hours.flatMap((value, hour) => (value !== (hours[hour - 1] ?? 0) ? [hour] : []));
  const busy = [...moves(today), ...moves(then)];
  if (!busy.length) return null;
  const from = Math.max(0, Math.min(...busy, 24 - 6));
  const to = Math.min(24, Math.max(...busy.map((hour) => hour + 1), Math.ceil(now), from + 6));
  const top = Math.max(1, ...today, ...then);
  const at = (hour, cents) => ({ x: (hour - from) / (to - from), y: cents / top, hour, cents });
  // The total of an hour is known at its end; the present hour ends now.
  const line = (hours, end) => [at(from, hours[from - 1] ?? 0), ...hours.slice(from, Math.ceil(end)).map((cents, i) => at(Math.min(from + i + 1, end), cents))];
  return { from, to, now, today: line(today, Math.max(now, from)), then: line(then, to), ticks: ticksOf(from, to) };
}

function ticksOf(from, to) {
  const step = to - from <= 8 ? 2 : to - from <= 16 ? 4 : 6;
  const ticks = [];
  for (let hour = Math.ceil(from / step) * step; hour <= to; hour += step) ticks.push({ hour, x: (hour - from) / (to - from) });
  return ticks;
}

/** «9 ص» / "9 AM", for a full hour from 0 to 24. */
export function hourText(hour, english) {
  const [morning, evening] = english ? ['AM', 'PM'] : ['ص', 'م'];
  return `${hour % 12 || 12} ${hour % 24 >= 12 ? evening : morning}`;
}
