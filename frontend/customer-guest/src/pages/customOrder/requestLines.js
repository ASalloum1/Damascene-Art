// The custom order's product lines (spec #245), ported from the approved prototype
// (#244, 59788eac): form state, the step checks, the catalog the product list shows,
// and the request body for `POST /api/customers/special-orders`.
//
// A sent line (StoreSpecialOrderRequest): { product_id: number | null, quantity, description }.
// `product_id: null` is «أخرى», whose description is then required. In the form a line
// also carries `key` and `choice` ('' until the customer picks, then 'product' or 'other'),
// because an unpicked line and an «أخرى» line both have no product id, and `product`,
// the catalog product shown on the line.

import { useCallback, useEffect, useState } from 'react';
import { customerFetch } from '../../api/customerAuth.js';
import { mapCatalogProduct } from '../../api/catalogApi.js';

// Same rules as StoreSpecialOrderRequest.
export const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const PHOTO_MAX_BYTES = 10 * 1024 * 1024;
export const MAX_LINES = 20;
const MAX_QUANTITY = 99999;
/** SEAM(#259): a wholesale request asks for 2 of each product; #258 sends custom orders only. */
const CUSTOM_MIN_PER_PRODUCT = 1;

let lineSequence = 0;
/** A new line, its quantity at the minimum. */
export function newRequestLine(fields) {
  lineSequence += 1;
  return {
    key: `request-line-${lineSequence}`,
    choice: '',
    product_id: null,
    product: null,
    quantity: String(CUSTOM_MIN_PER_PRODUCT),
    description: '',
    ...fields,
  };
}

export const minPerProduct = () => CUSTOM_MIN_PER_PRODUCT;

export const emptyCustomRequest = () => ({ lines: [newRequestLine()], budget: '', photo: null });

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

/** Line errors are keyed `<line key>.<product|quantity|description>`. */
function checkLines(lines, t, errors) {
  const min = minPerProduct();
  for (const line of lines) {
    if (!line.choice) errors[`${line.key}.product`] = t.lineChooseProduct;
    const quantity = Number(line.quantity);
    if (!isWholeNumber(line.quantity) || quantity < min || quantity > MAX_QUANTITY) {
      errors[`${line.key}.quantity`] = t.quantityInvalid;
    }
    if (line.choice === 'other' && !line.description.trim()) {
      errors[`${line.key}.description`] = t.lineDescribeOther;
    }
  }
}

/**
 * Checks one step's fields (`lines`, `budget`, `photo`). Sets `form` to the summary
 * message when anything fails.
 */
export function checkRequestStep(values, names, t) {
  const errors = {};
  if (names.includes('lines')) checkLines(values.lines, t, errors);
  if (names.includes('budget')) {
    if (!String(values.budget).trim()) errors.budget = t.required;
    else if (!positiveAmount(values.budget)) errors.budget = t.budgetInvalid;
  }
  if (names.includes('photo') && photoProblem(values.photo)) errors.photo = t.photoError;
  const problems = Object.values(errors);
  if (problems.length) {
    const missing = problems.some((message) => [t.required, t.lineChooseProduct, t.lineDescribeOther].includes(message));
    errors.form = missing ? t.fillRequired : t.reviewFields;
  }
  return errors;
}

/** After a failed check, move focus to the first invalid field (or a marked anchor). */
export const focusFirstInvalid = (root) => {
  window.requestAnimationFrame(() => {
    root?.querySelector('[aria-invalid="true"], [data-invalid-anchor]')?.focus();
  });
};

/** The multipart body of `POST /api/customers/special-orders`. */
export function toRequestBody(values) {
  const body = new FormData();
  body.append('type', 'custom');
  values.lines.forEach((line, index) => {
    if (line.choice === 'product' && line.product_id) body.append(`lines[${index}][product_id]`, String(line.product_id));
    body.append(`lines[${index}][quantity]`, String(Number(line.quantity)));
    const description = line.description.trim();
    if (description) body.append(`lines[${index}][description]`, description);
  });
  body.append('budget', String(values.budget).trim());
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
