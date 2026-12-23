// The product lines both request types share (spec #245), ported from the approved
// prototype (#244, 59788eac): form state, the step checks of a custom order («طلب مخصص»)
// and a wholesale request («طلب جملة», #259), the catalog the product list shows, and
// the request body for `POST /api/customers/special-orders`.
//
// A sent line (StoreSpecialOrderRequest): { product_id: number | null, quantity, description }.
// `product_id: null` is «أخرى», whose description is then required. In the form a line
// also carries `key` and `choice` ('' until the customer picks, then 'product' or 'other'),
// because an unpicked line and an «أخرى» line both have no product id, `product`,
// the catalog product shown on the line, and `asked` on a line a sold-out product opened
// (#375): `{ id, status }`, where status is 'loading', then 'failed' or 'gone' if it did not load.

import { useCallback, useEffect, useState } from 'react';
import { customerFetch } from '../../api/customerAuth.js';
import { mapCatalogProduct } from '../../api/catalogApi.js';

// Same rules as StoreSpecialOrderRequest.
export const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const PHOTO_MAX_BYTES = 10 * 1024 * 1024;
export const MAX_LINES = 20;
const MAX_QUANTITY = 99999;
// A wholesale request needs at least 2 of each product (owner, 11 Dec 2026; the server's
// SpecialOrder::WHOLESALE_MIN_PER_PRODUCT). The minimum will differ per product, which the
// customer is told.
const WHOLESALE_MIN_PER_PRODUCT = 2;
const CUSTOM_MIN_PER_PRODUCT = 1;

export const minPerProduct = (type) => (type === 'wholesale' ? WHOLESALE_MIN_PER_PRODUCT : CUSTOM_MIN_PER_PRODUCT);

let lineSequence = 0;
/** A new line, its quantity at the type's minimum. */
export function newRequestLine(fields, type = 'custom') {
  lineSequence += 1;
  return {
    key: `request-line-${lineSequence}`,
    choice: '',
    product_id: null,
    product: null,
    quantity: String(minPerProduct(type)),
    description: '',
    ...fields,
  };
}

export const emptyCustomRequest = () => ({ lines: [newRequestLine()], budget: '', photo: null });

/** One line for each sold-out product the form was opened for (#375), empty until it loads. */
export const askedLines = (products) => products.slice(0, MAX_LINES)
  .map(({ id, quantity }) => newRequestLine({ quantity, asked: { id, status: 'loading' } }));

/** The wholesale form: the lines, then the organization and delivery (form C's fields). */
export const emptyWholesaleRequest = () => ({
  lines: [newRequestLine({}, 'wholesale')],
  orgName: '',
  orgType: '',
  phone: '',
  city: '',
  date: '',
  budget: '',
  basis: 'total',
  customizations: [],
  notes: '',
  photo: null,
});

const isoDate = (date) => {
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 10);
};
/** The earliest delivery date the form accepts (tomorrow), for the date input's `min`. */
export const earliestDelivery = () => isoDate(new Date(Date.now() + 24 * 60 * 60 * 1000));

/** Values, errors and a setter that clears the edited field's error. */
export function useRequestForm(initial) {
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
export const photoProblem = (photo) => Boolean(photo) && (!PHOTO_TYPES.includes(photo.type) || photo.size > PHOTO_MAX_BYTES);

const phoneDigits = (value) => String(value).replace(/\D/g, '').length;

/** Line errors are keyed `<line key>.<product|quantity|description>`. */
function checkLines(lines, type, errors) {
  const min = minPerProduct(type);
  for (const line of lines) {
    if (!line.choice) errors[`${line.key}.product`] = 'lineChooseProduct';
    const quantity = Number(line.quantity);
    if (!isWholeNumber(line.quantity) || quantity < 1 || quantity > MAX_QUANTITY) {
      errors[`${line.key}.quantity`] = 'quantityInvalid';
    } else if (quantity < min) {
      errors[`${line.key}.quantity`] = 'lineWholesaleMin';
    }
    if (line.choice === 'other' && !line.description.trim()) {
      errors[`${line.key}.description`] = 'lineDescribeOther';
    }
  }
}

/**
 * Checks one step's fields: `lines`, `budget` (required), `optionalBudget`, `photo`, and
 * the wholesale `orgName`, `orgType`, `phone`, `city`, `date` and `otherNote`. Sets `form` to the
 * summary message when anything fails. An error is the name of its text in requestCopy.js, which
 * `errorTexts` words when it shows, so it follows a language switch (#179).
 */
export function checkRequestStep(values, names, type = 'custom') {
  const errors = {};
  for (const name of names) {
    const value = values[name];
    switch (name) {
      case 'lines':
        checkLines(values.lines, type, errors);
        break;
      case 'orgName':
      case 'orgType':
      case 'city':
        if (!String(value).trim()) errors[name] = 'required';
        break;
      case 'phone':
        if (!String(value).trim()) errors.phone = 'required';
        else if (!/^\+?[\d\s()-]+$/.test(value.trim()) || phoneDigits(value) < 7) errors.phone = 'phoneInvalid';
        break;
      case 'date':
        if (value && value < earliestDelivery()) errors.date = 'deliveryDatePast';
        break;
      case 'budget':
        if (!String(value).trim()) errors.budget = 'required';
        else if (!positiveAmount(value)) errors.budget = 'budgetInvalid';
        break;
      case 'optionalBudget':
        if (String(values.budget).trim() && !positiveAmount(values.budget)) errors.budget = 'budgetInvalid';
        break;
      case 'otherNote':
        // Round 3 (owner, 58): «أخرى» under «ملاحظات على الطلب» opens a note box.
        if (values.customizations?.includes('other') && !String(values.notes).trim()) errors.notes = 'customizationOtherRequired';
        break;
      case 'photo':
        if (photoProblem(values.photo)) errors.photo = 'photoError';
        break;
      default:
        break;
    }
  }
  const problems = Object.values(errors);
  if (problems.length) {
    const missing = problems.some((problem) => ['required', 'lineChooseProduct', 'lineDescribeOther'].includes(problem));
    errors.form = missing ? 'fillRequired' : 'reviewFields';
  }
  return errors;
}

/** The errors of `checkRequestStep` in the page's language. */
export const errorTexts = (errors, t, type) => Object.fromEntries(Object.entries(errors)
  .map(([name, problem]) => [name, problem === 'lineWholesaleMin' ? t.lineWholesaleMin(minPerProduct(type)) : t[problem]]));

/** After a failed check, move focus to the first invalid field (or a marked anchor). */
export const focusFirstInvalid = (root) => {
  window.requestAnimationFrame(() => {
    root?.querySelector('[aria-invalid="true"], [data-invalid-anchor]')?.focus();
  });
};

/** The multipart body of `POST /api/customers/special-orders`. */
export function toRequestBody(values, type = 'custom') {
  const body = new FormData();
  body.append('type', type);
  values.lines.forEach((line, index) => {
    if (line.choice === 'product' && line.product_id) body.append(`lines[${index}][product_id]`, String(line.product_id));
    body.append(`lines[${index}][quantity]`, String(Number(line.quantity)));
    const description = line.description.trim();
    if (description) body.append(`lines[${index}][description]`, description);
  });
  const budget = String(values.budget).trim();
  if (budget) body.append('budget', budget);
  if (type === 'wholesale') {
    body.append('organization[name]', values.orgName.trim());
    body.append('organization[type]', values.orgType);
    body.append('contact[phone]', values.phone.trim());
    body.append('delivery[city]', values.city.trim());
    if (values.date) body.append('delivery[date]', values.date);
    if (budget) body.append('budget_basis', values.basis);
    values.customizations.forEach((value) => body.append('customizations[]', value));
    // The «أخرى» note (58); the server keeps it only with «أخرى» ticked.
    if (values.customizations.includes('other')) body.append('notes', values.notes.trim());
  }
  if (values.photo) body.append('photo', values.photo, values.photo.name);
  return body;
}

/**
 * The catalog the product list offers (`GET /api/customers/products`), loaded on first
 * open. `status` is 'idle', 'loading', 'ready' or 'error'; `load()` (re)tries.
 */
export function useCatalogProducts(baseUrl, path) {
  const [state, setState] = useState({ status: 'idle', products: [] });

  const load = useCallback(() => {
    setState((prev) => ({ ...prev, status: 'loading' }));
    customerFetch(`${baseUrl}${path}`, { headers: { Accept: 'application/json', 'ngrok-skip-browser-warning': 'true' } })
      .then(async (response) => {
        if (!response.ok) throw Object.assign(new Error('products request failed'), { status: response.status });
        const payload = await response.json();
        const products = (payload?.data?.products ?? []).map(mapCatalogProduct).filter((product) => product.id);
        setState({ status: 'ready', products });
      })
      .catch((error) => {
        console.error('useCatalogProducts.load: failed to load products', { status: error?.status });
        setState((prev) => ({ ...prev, status: 'error' }));
      });
  }, [baseUrl, path]);

  return { ...state, load };
}

/** Keeps `load` from running twice for the same open. */
export function useLoadOnce(open, status, load) {
  useEffect(() => {
    if (open && status === 'idle') load();
  }, [open, status, load]);
}
