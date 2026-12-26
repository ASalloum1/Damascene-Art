import { ArrowLeftRight, Calculator, ClipboardCheck, PackageCheck, PackageX, ReceiptText, Truck } from 'lucide-react';
import { countWords } from '../countWords.mjs';
import { formatMoney } from '../dailyWorkbenchHelpers.mjs';
import { isolateMoney } from '../inlineValue.jsx';

const pieces = (task, lang) => (task.quantity ? countWords('piece', task.quantity, lang) : null);

/**
 * How each kind of work reads in its row. `title` names the thing, `amount` is what the hands need (how many, how
 * much), `about` is the rest in quiet ink. `press` is one press; `form` opens the fields under the row; `open` goes there.
 */
const TEXTS = {
  order_allocations_awaiting_handoff: { glyph: PackageCheck, press: ['تأكيد التسليم', 'Confirm handoff'], done: ['سُلّم للأونلاين', 'Handed over'] },
  branch_settlements_awaiting_receipt: {
    glyph: ReceiptText,
    form: ['عدّ واستلام', 'Count & receive'],
    title: (task, t) => t('دفعة من المتجر الإلكتروني', 'Payment from the online store'),
    amount: (task) => formatMoney(task.action_payload.outstanding_amount),
    about: (task, t) => (task.action_payload.outstanding_amount === task.action_payload.sent_amount
      ? null
      : t(`باقية من ${formatMoney(task.action_payload.sent_amount)}`, `left of ${formatMoney(task.action_payload.sent_amount)}`)),
    done: ['سُجّل الاستلام', 'Received'],
  },
  incoming_transfers_awaiting_receipt: { glyph: Truck, form: ['عدّ واستلام', 'Count & receive'], from: true, done: ['سُجّل الاستلام', 'Received'] },
  outgoing_transfers_awaiting_dispatch: { glyph: Truck, press: ['تأكيد الإرسال', 'Confirm dispatch'], from: true, done: ['أُرسل', 'Sent'] },
  order_shortages_awaiting_decision: {
    glyph: PackageX,
    open: ['حلّ النقص', 'Resolve'],
    amount: (task, t, lang) => t(`ناقص ${countWords('piece', task.quantity, 'ar')}`, `${countWords('piece', task.quantity, lang)} missing`),
    from: true,
  },
  orders_ready_to_ship: {
    glyph: Truck,
    form: ['شحن', 'Ship'],
    title: (task, t, lang) => task[lang].counterparty,
    amount: (task, t, lang) => [countWords('product', task.quantity, lang), formatMoney(task.action_payload.order_total)].join(t('، ', ', ')),
    done: ['شُحن', 'Shipped'],
  },
  incoming_allocations_awaiting_receipt: { glyph: PackageCheck, press: ['تأكيد الاستلام', 'Confirm receipt'], from: true, done: ['سُجّل الاستلام', 'Received'] },
  product_requests_awaiting_review: {
    glyph: ClipboardCheck,
    open: ['مراجعة', 'Review'],
    amount: (task, t, lang) => (task.action_payload.request_type === 'restock' ? pieces(task, lang) ?? t('تعبئة مخزون', 'Restock') : null),
    from: true,
    noRef: true,
  },
  transfer_differences_awaiting_review: { glyph: ArrowLeftRight, open: ['مراجعة الفرق', 'Review'], sentence: true },
  settlements_with_shortfalls: { glyph: ReceiptText, form: ['حسم النقص', 'Settle it'], sentence: true, done: ['سُجّلت النتيجة', 'Recorded'] },
  cash_count_discrepancies: { glyph: Calculator, audit: ['تدقيق', 'Audit'], sentence: true, noRef: true },
  warehouse_allocations_awaiting_handoff: { glyph: PackageCheck, press: ['تأكيد التسليم', 'Confirm handoff'], done: ['سُلّم للأونلاين', 'Handed over'] },
};

export function taskText(task, lang) {
  const t = (ar, en) => (lang === 'en' ? en : ar);
  const kind = TEXTS[task.key] ?? { glyph: ClipboardCheck, open: [task.ar.cta, task.en.cta] };
  const copy = task[lang] ?? task.ar;
  const how = ['press', 'form', 'open', 'audit'].find((name) => kind[name]);
  const about = kind.sentence ? copy.subtitle : kind.about ? kind.about(task, t) : kind.from ? copy.counterparty : null;
  return {
    glyph: kind.glyph,
    title: kind.title ? kind.title(task, t, lang) : task.product_name ?? copy.title,
    amount: kind.sentence ? null : isolateMoney(kind.amount ? kind.amount(task, t, lang) : pieces(task, lang)),
    strong: task.quantity > 1 || Boolean(kind.amount),
    about: isolateMoney(about),
    // A warehouse row's own number means nothing to its reader; the order's does.
    reference: kind.noRef ? null : task.action_payload?.order_ref ?? task.ref,
    how,
    action: kind[how][lang === 'en' ? 1 : 0],
    done: kind.done?.[lang === 'en' ? 1 : 0],
  };
}
