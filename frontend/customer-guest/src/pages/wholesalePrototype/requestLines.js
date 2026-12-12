// PROTOTYPE ONLY (#244), round 2. The product lines both request types share, their
// checks, the example values, and the requests sent in this tab (sessionStorage) that
// `/orders?variant=C` lists. Nothing here talks to the server.
//
// Contract line (wholesaleFields.js): { product_id: number | null, quantity, description }.
// `product_id: null` is «أخرى». In the form a line also carries `key` and `choice`
// ('' until the customer picks, then 'product' or 'other'), because an unpicked line
// and an «أخرى» line both have no product id. toContractLine() drops both.

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  CUSTOM_MIN_PER_PRODUCT,
  WHOLESALE_MIN_PER_PRODUCT,
} from '../../../../shared/specialRequestsPrototype/wholesaleFields.js';
import { checkFields, emptyWholesale } from './prototypeForm.js';

export const minPerProduct = (type) => (type === 'wholesale' ? WHOLESALE_MIN_PER_PRODUCT : CUSTOM_MIN_PER_PRODUCT);

let lineSequence = 0;
/** A new line, its quantity at the type's minimum. */
export function newRequestLine(type, fields) {
  lineSequence += 1;
  return {
    key: `request-line-${lineSequence}`,
    choice: '',
    product_id: null,
    quantity: String(minPerProduct(type)),
    description: '',
    ...fields,
  };
}

export const toContractLine = (line) => ({
  product_id: line.choice === 'product' ? line.product_id : null,
  quantity: Number(line.quantity),
  description: line.description.trim(),
});

export const emptyCustomRequest = () => ({ lines: [newRequestLine('custom')], budget: '', photo: null });
export const emptyWholesaleRequest = () => ({ ...emptyWholesale(), lines: [newRequestLine('wholesale')] });

const isWholeNumber = (value) => /^\d+$/.test(String(value).trim());

/** Line errors are keyed `<line key>.<product|quantity|description>`. */
function checkLines(lines, type, t, errors) {
  const min = minPerProduct(type);
  for (const line of lines) {
    if (!line.choice) errors[`${line.key}.product`] = t.lineChooseProduct;
    if (!isWholeNumber(line.quantity) || Number(line.quantity) < 1) {
      errors[`${line.key}.quantity`] = t.quantityInvalid;
    } else if (Number(line.quantity) < min) {
      errors[`${line.key}.quantity`] = t.lineWholesaleMin(min);
    }
    if (line.choice === 'other' && !line.description.trim()) {
      errors[`${line.key}.description`] = t.lineDescribeOther;
    }
  }
}

/**
 * Checks one step: `lines` with the round-2 rules, every other name through the
 * round-1 checkFields. Sets `form` to the summary message when anything fails.
 */
export function checkRequestStep(values, names, type, t) {
  const errors = checkFields(values, names.filter((name) => name !== 'lines'), t);
  delete errors.form;
  if (names.includes('lines')) checkLines(values.lines, type, t, errors);
  const problems = Object.values(errors);
  if (problems.length) {
    const missing = problems.some((message) => [t.required, t.lineChooseProduct, t.lineDescribeOther].includes(message));
    errors.form = missing ? t.fillRequired : t.reviewFields;
  }
  return errors;
}

// PROTOTYPE ONLY: the bar's «تعبئة بمثال» values.
export const exampleCustomRequest = (english) => ({
  lines: [
    newRequestLine('custom', {
      choice: 'product',
      product_id: 1,
      quantity: '1',
      description: english ? 'A wider frame, in calmer blues than the photo' : 'بإطار أعرض، وبألوان زرقاء أهدأ من الصورة',
    }),
    newRequestLine('custom', {
      choice: 'other',
      quantity: '2',
      description: english
        ? 'Inlaid wooden jewelry box, about 25×15 cm, with the initials «R.S.» on the lid'
        : 'علبة مجوهرات من الخشب المطعّم بالصدف، نحو 25×15 سم، وعلى غطائها الحرفان «ر.س»',
    }),
  ],
  budget: '450',
  photo: null,
});

export const exampleWholesaleRequest = (english) => ({
  ...emptyWholesale(),
  orgName: english ? 'Jasmine Hotel' : 'فندق الياسمين',
  orgType: 'hotel',
  phone: '+963 944 123 456',
  city: english ? 'Damascus' : 'دمشق',
  date: '2027-01-20',
  budget: '6000',
  basis: 'total',
  customizations: ['logo', 'gift_wrap'],
  lines: [
    newRequestLine('wholesale', {
      choice: 'product',
      product_id: 4,
      quantity: '40',
      description: english ? 'For the corridors and lobby' : 'للممرات والردهة',
    }),
    newRequestLine('wholesale', { choice: 'product', product_id: 3, quantity: '25' }),
    newRequestLine('wholesale', {
      choice: 'other',
      quantity: '60',
      description: english ? 'Brass key tags engraved with the room number' : 'ميداليات مفاتيح نحاسية محفور عليها رقم الغرفة',
    }),
  ],
});

// ── Requests sent in this tab ────────────────────────────────────────────
// PROTOTYPE ONLY: stands in for the server's list until the requests have a table.

const SENT_KEY = 'damascene.prototype244.sentRequests';
const FIRST_NUMBER = { custom: 42, wholesale: 13 }; // after the staff stand-ins (#41, #12)

export function readSentRequests() {
  try {
    const list = JSON.parse(window.sessionStorage.getItem(SENT_KEY) ?? '[]');
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

/** The next stand-in number for a type, past every number already sent in this tab. */
export function nextRequestNumber(type) {
  const taken = readSentRequests().filter((request) => request.type === type).map((request) => request.number);
  return Math.max(FIRST_NUMBER[type] - 1, ...taken) + 1;
}

/** Records a sent request; storage failures (private mode, quota) are ignored. */
export function recordSentRequest(request) {
  try {
    window.sessionStorage.setItem(SENT_KEY, JSON.stringify([request, ...readSentRequests()]));
  } catch {
    /* the sent screen still shows; only the «طلباتي» block misses it */
  }
}

const forcedState = () => new URLSearchParams(window.location.search).get('wholesale-state') ?? 'ok';

/**
 * The stubbed send: no network. Waits ~900 ms (about 4 s with `?wholesale-state=slow`),
 * then records the request in this tab and succeeds, or fails with `?wholesale-state=send-error`.
 */
export function useRequestSubmit() {
  const [status, setStatus] = useState('idle');
  const [sent, setSent] = useState(null);
  const timer = useRef(0);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  const submit = useCallback((request) => {
    const outcome = forcedState();
    window.clearTimeout(timer.current);
    setStatus('sending');
    timer.current = window.setTimeout(() => {
      if (outcome === 'send-error') {
        setStatus('error');
        return;
      }
      const record = { ...request, number: nextRequestNumber(request.type), sentAt: new Date().toISOString(), status: 'pending' };
      recordSentRequest(record);
      setSent(record);
      setStatus('sent');
    }, outcome === 'slow' ? 4000 : 900);
  }, []);

  const reset = useCallback(() => {
    window.clearTimeout(timer.current);
    setStatus('idle');
    setSent(null);
  }, []);

  return { status, sent, submit, reset, sending: status === 'sending' };
}
