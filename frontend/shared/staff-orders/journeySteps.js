import { countWords } from '../countWords.mjs';
import { contact, locationLabel, piecesOf, placesOf } from './labels.js';

// A step that left no date stands after the step before it, as the server ordered them; the others stand by their dates.
function inOrder(steps) {
  let last = 0;
  return steps
    .map((step, index) => {
      last = step.at ? Date.parse(step.at) : last;
      return { step, index, time: last };
    })
    .sort((a, b) => a.time - b.time || a.index - b.index)
    .map(({ step }) => step);
}

// Two products that the same person moved for the same place in the same minute are one thing that happened. The same
// product again is another thing: it was handed over, taken back and handed over once more.
function together(steps) {
  const all = [];
  const latest = new Map();
  for (const step of steps) {
    const key = step.piece == null || !step.at ? Symbol('alone') : [step.step, step.place, step.to, step.by?.id ?? step.by?.name, step.at.slice(0, 16)].join('|');
    const group = latest.get(key);
    if (group && !group.all.includes(step.piece)) {
      group.quantity += step.quantity ?? 1;
      group.all.push(step.piece);
    } else {
      const next = { ...step, quantity: step.quantity ?? 1, all: [step.piece] };
      latest.set(key, next);
      all.push(next);
    }
  }
  return all;
}

/**
 * The way of an order in words, from the steps the server keeps (`OrderJourney`) and then what is still to come (#404).
 * A step without a date or a person says only what is known.
 *
 * @param money — the desk's formatter
 * @returns {Array<{ key: string, title: string, at?: string | null, by?: string | null, more?: string, state: 'done' | 'next' | 'later' | 'stopped' }>}
 */
export function journeySteps(t, order, money, english) {
  const lang = english ? 'en' : 'ar';
  // An amount keeps its own order inside an Arabic sentence: $12.50, never 12.50$.
  const sum = (value) => `\u2066${money(value)}\u2069`;
  const place = (name) => locationLabel(t, name) ?? '—';
  // Which products it was, only for a part of the order.
  const items = order.items ?? [];
  const products = (pieces) => {
    const moved = items.filter((item) => (item.allocations ?? item.pieces ?? []).some(({ id }) => pieces.includes(id)));
    return moved.length < items.length ? moved.map((item) => item.product_name) : [];
  };
  const say = {
    placed: () => ({ title: t('وصل الطلب', 'Order placed'), by: contact(order).name }),
    own_stock: ({ pieces }) => ({ title: t(`${pieces} من رصيد المتجر الإلكتروني`, `${pieces} from the online store's own stock`) }),
    shortage: ({ from }) => ({ title: t(`بلاغ نقص من ${from}`, `${from} reported a shortage`), state: 'stopped' }),
    missing: ({ from, pieces }) => ({ title: t(`لم تصل ${pieces} من ${from}`, `${pieces} from ${from} did not arrive`), state: 'stopped' }),
    found: ({ from, pieces }) => ({ title: t(`وُجدت ${pieces} في ${from}، وعادت للتجهيز`, `${pieces} found at ${from}, to be prepared again`) }),
    replaced: ({ from, step }) => ({ title: t(`مصدر بديل: ${place(step.to)} بدلاً من ${from}`, `Other source: ${place(step.to)} instead of ${from}`) }),
    handed_off: ({ from, pieces }) => ({ title: t(`خرجت ${pieces} من ${from}`, `${pieces} handed over by ${from}`) }),
    handoff_undone: ({ from, pieces }) => ({ title: t(`تراجع ${from} عن التسليم، وبقيت ${pieces} عنده`, `${from} undid the handoff and kept ${pieces}`) }),
    received: ({ from, pieces }) => ({ title: t(`وصلت ${pieces} من ${from}`, `${pieces} received from ${from}`) }),
    shipped: ({ step }) => ({
      title: t('استلمت شركة الشحن الطرد', 'Handed to the carrier'),
      more: step.amount == null ? undefined : t(`أجرة الشحن المتفق عليها ${sum(step.amount)}`, `Agreed shipping price ${sum(step.amount)}`),
    }),
    delivered: () => ({ title: t('وصل الطرد إلى العميل', 'Delivered to the customer'), more: `${t(order.payment_method_label, order.payment_method_label_en)} · ${sum(order.total)}` }),
    refused: ({ from }) => ({ title: t('رفض العميل الطرد', 'Refused by the customer'), more: t(`يعود إلى ${from}`, `Goes back to ${from}`), state: 'stopped' }),
    parcel_received: ({ from }) => ({ title: t(`وصل الطرد المرفوض إلى ${from}`, `Refused parcel received at ${from}`) }),
    refunded: ({ from, step }) => ({
      title: t(`إرجاع في ${from}`, `Return at ${from}`),
      more: step.amount == null ? undefined
        : t(`أُعيد للعميل ${sum(step.amount)}`, `${sum(step.amount)} given back`)
          + (step.shipping ? t(`، منها ${sum(step.shipping)} أجرة الشحن`, `, ${sum(step.shipping)} of it for shipping`) : ''),
    }),
    cancelled: () => ({ title: t('أُلغي الطلب', 'Order cancelled'), state: 'stopped' }),
  };
  const done = together(inOrder(order.journey ?? [])).filter(({ step }) => say[step]).map((step, index) => ({
    key: `${step.step}-${step.piece ?? ''}-${index}`,
    at: step.at,
    by: step.by?.name,
    more: products(step.all).join(t('، ', ', ')) || undefined,
    state: 'done',
    ...say[step.step]({ step, from: place(step.place), pieces: countWords('piece', step.quantity, lang) }),
  }));

  const ahead = [];
  if (['new', 'processing'].includes(order.status) && piecesOf(order).length) {
    const mayCome = piecesOf(order).some((piece) => piece.status === 'shortage' && piece.missing_transfer?.waiting && !piece.missing_transfer.never_left);
    if (mayCome) ahead.push(t('وصول القطع الناقصة، أو مصدر بديل، أو إلغاء الطلب', 'The missing pieces arrive, or another source, or cancelling the order'));
    else if (placesOf(order, 'shortage').length) ahead.push(t('مصدر بديل، أو إلغاء الطلب', 'Another source, or cancelling the order'));
    for (const name of placesOf(order, 'reserved')) ahead.push(t(`التجهيز في ${place(name)}`, `Preparing at ${place(name)}`));
    if (piecesOf(order).some((piece) => ['reserved', 'in_transit', 'shortage'].includes(piece.status))) {
      ahead.push(t('وصول القطع إلى المتجر الإلكتروني', 'Pieces reach the online store'));
    }
    ahead.push(t('تسليم الطرد لشركة الشحن', 'Parcel to the carrier'), t('وصول الطرد إلى العميل', 'Delivery to the customer'));
  } else if (order.status === 'shipped') {
    ahead.push(t('وصول الطرد إلى العميل', 'Delivery to the customer'));
  }
  return [...done, ...ahead.map((title, index) => ({ key: `ahead-${index}`, title, state: index ? 'later' : 'next' }))];
}
