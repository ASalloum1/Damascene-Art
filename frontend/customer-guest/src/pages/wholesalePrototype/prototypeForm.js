// PROTOTYPE ONLY (#244). Form state, validation, the stubbed send and the stand-in
// example values for the storefront wholesale-request variants. Nothing here talks
// to the server: the wholesale request has no table or route yet.

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  WHOLESALE_MIN_QUANTITY,
  standInProduct,
  totalQuantity,
} from '../../../../shared/specialRequestsPrototype/wholesaleFields.js';

// Same rule as StoreSpecialOrderRequest: jpg, png or webp, at most 10 MB.
export const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const PHOTO_MAX_BYTES = 10 * 1024 * 1024;

const isoDate = (date) => {
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 10);
};
const TODAY = isoDate(new Date());
/** The earliest delivery date the form accepts (tomorrow), for the date input's `min`. */
export const EARLIEST_DELIVERY = isoDate(new Date(Date.now() + 24 * 60 * 60 * 1000));

export const emptyCustom = () => ({
  category: '',
  dimensions: '',
  budget: '',
  variants: '',
  description: '',
  photo: null,
});

/** The wholesale superset (wholesaleFields.js); each variant asks for a subset. */
export const emptyWholesale = () => ({
  orgName: '',
  orgType: '',
  contactName: '',
  phone: '',
  category: '', // variant A: one category
  quantity: '', // variant A: total quantity
  lines: [], // variants B and C: [{ key, productId, category, quantity, note }]
  city: '',
  date: '',
  budget: '',
  basis: 'total',
  customizations: [],
  notes: '',
  photo: null,
});

let lineSequence = 0;
/** A new item line; `productId` for a store product, `category` for one the store does not carry. */
export const newLine = (fields) => {
  lineSequence += 1;
  return { key: `line-${lineSequence}`, productId: null, category: '', quantity: '', note: '', ...fields };
};

/** Values, errors and a setter that clears the edited field's error. */
export function usePrototypeForm(initial) {
  const [values, setValues] = useState(initial);
  const [errors, setErrors] = useState({});

  const setField = useCallback((name, value) => {
    setValues((prev) => ({ ...prev, [name]: typeof value === 'function' ? value(prev[name]) : value }));
    setErrors((prev) => {
      if (!prev[name] && !prev.form) return prev;
      const next = { ...prev };
      delete next[name];
      delete next.form;
      return next;
    });
  }, []);

  const clearErrors = useCallback((names) => {
    setErrors((prev) => {
      const next = { ...prev };
      for (const name of names) delete next[name];
      delete next.form;
      return next;
    });
  }, []);

  return { values, setValues, errors, setErrors, setField, clearErrors };
}

const isWholeNumber = (value) => /^\d+$/.test(String(value).trim());
const positiveAmount = (value) => {
  const amount = Number(String(value).trim());
  return Number.isFinite(amount) && amount > 0;
};
const phoneDigits = (value) => String(value).replace(/\D/g, '').length;
const photoProblem = (photo) => photo && (!PHOTO_TYPES.includes(photo.type) || photo.size > PHOTO_MAX_BYTES);

/** Line errors are keyed `<line key>.<field>`; a whole-list problem is keyed `lines`. */
function checkLines(lines, t, mode, errors) {
  if (!lines.length) {
    errors.lines = t.itemsRequired;
    return;
  }
  let badLine = false;
  for (const line of lines) {
    if (mode === 'source' && !line.productId && !line.category) {
      errors[`${line.key}.source`] = t.required;
      badLine = true;
    }
    if (mode === 'free' && !line.productId) {
      if (!line.category) { errors[`${line.key}.category`] = t.required; badLine = true; }
      if (!line.note.trim()) { errors[`${line.key}.note`] = t.required; badLine = true; }
    }
    if (!isWholeNumber(line.quantity) || Number(line.quantity) < 1) {
      errors[`${line.key}.quantity`] = t.quantityInvalid;
      badLine = true;
    }
  }
  if (!badLine && totalQuantity(lines) < WHOLESALE_MIN_QUANTITY) {
    errors.lines = t.quantityMin(WHOLESALE_MIN_QUANTITY);
  }
}

/**
 * Checks the named fields only, so a stepper can validate one step at a time.
 * `lines` takes a mode: 'source' (product or category per line) or 'free' (category
 * and description on lines without a product).
 */
export function checkFields(values, names, t, { linesMode = 'source' } = {}) {
  const errors = {};
  for (const name of names) {
    const value = values[name];
    switch (name) {
      case 'category':
      case 'orgName':
      case 'orgType':
      case 'contactName':
      case 'city':
      case 'description':
        if (!String(value).trim()) errors[name] = t.required;
        break;
      case 'budget':
        if (!String(value).trim()) errors.budget = t.required;
        else if (!positiveAmount(value)) errors.budget = t.budgetInvalid;
        break;
      case 'details':
        if (!String(values.notes).trim()) errors.notes = t.required;
        break;
      case 'otherNote':
        // Round 3 (owner, 58): «أخرى» under «ملاحظات على الطلب» opens a note box.
        if (values.customizations?.includes('other') && !String(values.notes).trim()) errors.notes = t.customizationOtherRequired;
        break;
      case 'optionalBudget':
        if (String(values.budget).trim() && !positiveAmount(values.budget)) errors.budget = t.budgetInvalid;
        break;
      case 'phone':
        if (!String(value).trim()) errors.phone = t.required;
        else if (!/^\+?[\d\s()-]+$/.test(value.trim()) || phoneDigits(value) < 7) errors.phone = t.phoneInvalid;
        break;
      case 'quantity':
        if (!String(value).trim()) errors.quantity = t.required;
        else if (!isWholeNumber(value)) errors.quantity = t.quantityInvalid;
        else if (Number(value) < WHOLESALE_MIN_QUANTITY) errors.quantity = t.quantityMin(WHOLESALE_MIN_QUANTITY);
        break;
      case 'date':
        if (value && value <= TODAY) errors.date = t.deliveryDatePast;
        break;
      case 'lines':
        checkLines(values.lines, t, linesMode, errors);
        break;
      case 'photo':
        if (photoProblem(values.photo)) errors.photo = t.photoError;
        break;
      default:
        break;
    }
  }
  const problems = Object.values(errors);
  if (problems.length) {
    const missing = problems.some((message) => message === t.required || message === t.itemsRequired);
    errors.form = missing ? t.fillRequired : t.reviewFields;
  }
  return errors;
}

// Stand-in request numbers: the staff stand-ins end at special #41 and wholesale #12.
const nextNumber = { custom: 42, wholesale: 13 };
const takeRequestNumber = (kind) => {
  const number = nextNumber[kind];
  nextNumber[kind] += 1;
  return number;
};

/** After a failed check, move focus to the first invalid field (or a marked anchor). */
export const focusFirstInvalid = (root) => {
  window.requestAnimationFrame(() => {
    root?.querySelector('[aria-invalid="true"], [data-invalid-anchor]')?.focus();
  });
};

const forcedState = () => new URLSearchParams(window.location.search).get('wholesale-state') ?? 'ok';

/**
 * The stubbed send: no network. Waits ~900 ms (about 4 s with `?wholesale-state=slow`),
 * then succeeds with a stand-in number, or fails with `?wholesale-state=send-error`.
 */
export function useStubSubmit() {
  const [status, setStatus] = useState('idle');
  const [requestNumber, setRequestNumber] = useState(null);
  const timer = useRef(0);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  const submit = useCallback((kind) => {
    const outcome = forcedState();
    window.clearTimeout(timer.current);
    setStatus('sending');
    timer.current = window.setTimeout(() => {
      if (outcome === 'send-error') {
        setStatus('error');
        return;
      }
      setRequestNumber(takeRequestNumber(kind));
      setStatus('sent');
    }, outcome === 'slow' ? 4000 : 900);
  }, []);

  const reset = useCallback(() => {
    window.clearTimeout(timer.current);
    setStatus('idle');
    setRequestNumber(null);
  }, []);

  return { status, requestNumber, submit, reset, sending: status === 'sending' };
}

const money = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 });
/** «1,250 $»: the storefront writes prices as a number then `$`, with 0-9 digits. */
export const formatPrice = (amount) => `${money.format(amount)} $`;

/** Store-price estimate of the catalog lines; free lines have no price. */
export const estimateLines = (lines) => lines.reduce((sum, line) => {
  const product = line.productId ? standInProduct(line.productId) : null;
  return product ? sum + product.price * (Number(line.quantity) || 0) : sum;
}, 0);

// PROTOTYPE ONLY: example values for the bar's «تعبئة بمثال» button, so the owner can
// see a filled form, summary and review without typing.
export const exampleCustom = (english) => ({
  ...emptyCustom(),
  category: 'فسيفساء / موزاييك',
  dimensions: english ? '60×40 cm' : '60×40 سم',
  budget: '450',
  variants: english ? 'Blue and gold, geometric pattern' : 'أزرق وذهبي، نقشة هندسية',
  description: english
    ? 'A mosaic mirror for the entrance with a wide frame, in calmer colors than the photo.'
    : 'مرآة فسيفساء لمدخل البيت بإطار عريض، بألوان أهدأ من الصورة.',
});

export const exampleWholesale = (english) => ({
  ...emptyWholesale(),
  orgName: english ? 'Jasmine Hotel' : 'فندق الياسمين',
  orgType: 'hotel',
  contactName: english ? 'Samer Khoury' : 'سامر خوري',
  phone: '+963 944 123 456',
  category: 'نحاسيات',
  quantity: '65',
  lines: [
    newLine({ productId: 4, quantity: '40', note: english ? 'For the corridors and lobby' : 'للممرات والردهة' }),
    newLine({ productId: 3, quantity: '25' }),
  ],
  city: english ? 'Damascus' : 'دمشق',
  date: '2027-01-20',
  budget: '6000',
  basis: 'total',
  customizations: ['logo', 'gift_wrap'],
  notes: english
    ? 'We are refreshing the hotel before the season: dark copper lanterns, and trays with the hotel logo engraved in the middle.'
    : 'نجدد ديكور الفندق قبل الموسم: فوانيس بلون نحاسي داكن، وصوانٍ بشعار الفندق محفوراً في الوسط.',
});
