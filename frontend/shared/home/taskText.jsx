import { ArrowLeftRight, Calculator, ClipboardCheck, PackageCheck, PackageX, ReceiptText, Truck } from 'lucide-react';
import { countWords } from '../countWords.mjs';
import { formatMoney } from '../dailyWorkbenchHelpers.mjs';
import { isolateMoney } from '../inlineValue.jsx';
import { FEWER_ARRIVED, receiveWords } from '../receiveWords.mjs';
import { orderOf } from './homeModel.mjs';

const pieces = (task, lang) => (task.quantity ? countWords('piece', task.quantity, lang) : null);

/** A restock request of several products has no one name: it says how many they are. */
const requestTitle = ({ action_payload: { products_count: count }, title }, t) => (count > 1
  ? t(`تعبئة ${countWords('product', count, 'ar', { afterPreposition: true })}`, `Restock ${countWords('product', count, 'en')}`)
  : title);

/** What a request asks for: more pieces of a product, a new product, or other words and photos on one. */
function requestWords({ action_payload: { request_type: type, products_count: count }, quantity }, t, lang) {
  if (count > 1) return countWords('piece', quantity, lang);
  if (type === 'addition') return t('إضافة منتج جديد', 'New product');
  if (type !== 'restock') return t('تعديل بيانات', 'Edit details');
  return quantity ? t(`تعبئة ${countWords('piece', quantity, 'ar', { afterPreposition: true })}`, `Restock ${countWords('piece', quantity, lang)}`) : t('تعبئة مخزون', 'Restock');
}

/**
 * How each kind of work reads in its row. `title` names the thing, `amount` is what the hands need (how many, how
 * much), `about` is the rest in quiet ink. `press` is one press; `form` opens the fields under the row; `open` goes there.
 * `less` is a second button beside the press, which opens the fields for a number that is not the whole.
 */
const TEXTS = {
  order_allocations_awaiting_handoff: { glyph: PackageCheck, press: ['تأكيد التسليم', 'Confirm handoff'], done: ['سُلّم للأونلاين', 'Handed over'] },
  branch_settlements_awaiting_receipt: {
    glyph: ReceiptText,
    form: ({ action_payload: payment }) => (payment.reported_short ? ['وصل الباقي', 'The rest came'] : ['عدّ واستلام', 'Count & receive']),
    title: (task, t) => t('دفعة من المتجر الإلكتروني', 'Payment from the online store'),
    amount: ({ action_payload: payment }, t) => {
      const [left, sent] = [payment.outstanding_amount, payment.sent_amount].map(formatMoney);
      return payment.reported_short ? t(`ناقص ${left} من ${sent}`, `${left} of ${sent} missing`) : left;
    },
    about: ({ action_payload: payment }, t) => (payment.reported_short ? t('أُبلغ مدير المتاجر', 'The stores manager was told') : null),
    done: ['سُجّل الاستلام', 'Received'],
  },
  incoming_transfers_awaiting_receipt: { glyph: Truck, form: ['عدّ واستلام', 'Count & receive'], from: true, done: ['سُجّل الاستلام', 'Received'] },
  outgoing_transfers_awaiting_dispatch: { glyph: Truck, press: ['تأكيد الإرسال', 'Confirm dispatch'], from: true, done: ['أُرسل', 'Sent'] },
  transfer_shortages_to_follow_up: { glyph: ArrowLeftRight, open: ['متابعة النقص', 'Follow up'], sentence: true },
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
  incoming_allocations_awaiting_receipt: {
    glyph: PackageCheck,
    // One piece came or did not. Of several, fewer may have come (ADR 0064).
    press: ({ quantity }) => receiveWords(quantity),
    less: ({ quantity }) => (quantity > 1 ? FEWER_ARRIVED : null),
    from: true,
    done: ['سُجّل الاستلام', 'Received'],
  },
  product_requests_awaiting_review: {
    glyph: ClipboardCheck,
    open: ['مراجعة', 'Review'],
    title: (task, t, lang) => requestTitle({ ...task, title: task[lang].title }, t),
    amount: (task, t, lang) => requestWords(task, t, lang),
    from: true,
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
  const wordsOf = (name) => (typeof kind[name] === 'function' ? kind[name](task) : kind[name]);
  const how = ['form', 'press', 'open', 'audit'].find(wordsOf);
  const about = kind.sentence ? copy.subtitle : kind.about ? kind.about(task, t) : kind.from ? copy.counterparty : null;
  return {
    glyph: kind.glyph,
    title: kind.title ? kind.title(task, t, lang) : task.product_name ?? copy.title,
    amount: kind.sentence ? null : isolateMoney(kind.amount ? kind.amount(task, t, lang) : pieces(task, lang)),
    strong: task.quantity > 1 || Boolean(kind.amount),
    about: isolateMoney(about),
    reference: kind.noRef ? null : orderOf(task),
    how,
    action: wordsOf(how)[lang === 'en' ? 1 : 0],
    less: wordsOf('less')?.[lang === 'en' ? 1 : 0],
    done: kind.done?.[lang === 'en' ? 1 : 0],
  };
}
