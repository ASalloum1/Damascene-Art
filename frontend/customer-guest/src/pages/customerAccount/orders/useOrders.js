// The customer's orders for the #250 variants B and C: the same requests as
// MyOrdersPage (variant A), returning state so each variant writes its own copy.
// Unlike A, which shows any failed list request as an empty list, a failed
// request here is an error the customer can retry.
import { useCallback, useEffect, useRef, useState } from 'react';
import { customerFetch } from '../../../api/customerAuth.js';
import { customerErrorMessage, pageLanguage, readCustomerResponse } from '../../../utils/customerApi.js';
import { useApi } from '../../../context/apiContext.js';
import { AR_LOCALE } from '../../../utils/locale.js';

export const orderDate = (order) => order?.placed_at ?? order?.created_at;

export async function loadOrders({ baseUrl, buildRequestInit }, signal) {
  const response = await customerFetch(
    `${baseUrl}/api/customers/orders`,
    buildRequestInit({ method: 'GET', signal }),
  );
  const data = await readCustomerResponse(response);
  const list = data?.data?.orders;
  if (!Array.isArray(list)) throw new Error('Missing order list');
  return list.toSorted(
    (a, b) => new Date(orderDate(b) ?? 0).getTime() - new Date(orderDate(a) ?? 0).getTime(),
  );
}

/** @returns {{ status: 'loading' | 'error' | 'ready', orders: object[], reload: () => void }} */
export function useOrders() {
  const { baseUrl, buildRequestInit } = useApi();
  const [state, setState] = useState({ status: 'loading', orders: [] });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    loadOrders({ baseUrl, buildRequestInit }, controller.signal)
      .then((orders) => {
        if (!controller.signal.aborted) setState({ status: 'ready', orders });
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        console.error('useOrders: orders request failed', { status: err?.status });
        setState({ status: 'error', error: customerErrorMessage(err), orders: [] });
      });
    return () => controller.abort();
  }, [baseUrl, buildRequestInit, attempt]);

  const reload = () => {
    setState({ status: 'loading', orders: [] });
    setAttempt((current) => current + 1);
  };

  return { ...state, reload };
}

/**
 * One order, its optional return request (POST /orders/:id/return-requests), and its invoice sent
 * again by email (POST /orders/:id/invoice).
 * @returns {{ status: 'loading' | 'error' | 'missing' | 'ready', order: object | null, reload: () => void,
 *   sendInvoice: () => Promise<{ ok: boolean, email?: string, message?: string }>,
 *   submitReturn: (items: object[]) => Promise<{ ok: boolean, request?: object, message?: string }> }}
 */
export function useOrder(orderId) {
  const { baseUrl, buildRequestInit } = useApi();
  const [state, setState] = useState({ status: 'loading', order: null });
  const requestRef = useRef(null);

  const reload = useCallback(async () => {
    requestRef.current?.abort();
    const controller = new AbortController();
    requestRef.current = controller;
    setState({ status: 'loading', order: null });
    try {
      const response = await customerFetch(
        `${baseUrl}/api/customers/orders/${orderId}`,
        buildRequestInit({ method: 'GET', signal: controller.signal }),
      );
      if (response.status === 404) {
        if (!controller.signal.aborted) setState({ status: 'missing', order: null });
        return;
      }
      const data = await readCustomerResponse(response);
      const order = data?.data?.order ?? null;
      if (!order) throw new Error('Missing order details');
      if (!controller.signal.aborted) setState({ status: 'ready', order });
    } catch (err) {
      if (controller.signal.aborted) return;
      console.error('useOrder.reload: order request failed', { orderId, status: err?.status });
      setState({ status: 'error', error: customerErrorMessage(err), order: null });
    }
  }, [baseUrl, buildRequestInit, orderId]);

  useEffect(() => {
    void reload();
    return () => requestRef.current?.abort();
  }, [reload]);

  const submitReturn = async (items) => {
    const result = await submitReturnRequest({ baseUrl, buildRequestInit }, orderId, items);
    if (result.ok) {
      setState((current) => ({ ...current, order: { ...current.order, return_request: result.request } }));
    } else if (result.returnWindow) {
      setState((current) => ({ ...current, order: { ...current.order, return_window: result.returnWindow } }));
    }
    return result;
  };

  const sendInvoice = async () => {
    const result = await resendInvoice({ baseUrl, buildRequestInit }, orderId);
    // Cancelled while the page was open: show it as it is now.
    if (result.cancelled) setState((current) => ({ ...current, order: { ...current.order, status: 'cancelled' } }));
    return result;
  };

  return { ...state, reload, submitReturn, sendInvoice };
}

export function progressSteps(step, dates) {
  return ['new', 'processing', 'shipped', 'completed'].map((key, index) => ({
    key,
    current: index === step && key !== 'completed',
    complete: index < step || (index === step && key === 'completed'),
    date: index <= step ? dates[key] : undefined,
  }));
}

export function stepDates(order) {
  return Object.fromEntries((order?.tracking_steps ?? []).filter((step) => step.date).map((step) => [step.key, step.date]));
}

const RESEND_INVOICE_COPY = {
  byCode: {
    invoice_resend_limit: {
      ar: 'بلغت الحد اليومي لإعادة إرسال فاتورة هذا الطلب. حاول مرة أخرى غداً.',
      en: 'You have reached today’s limit for sending the invoice of this order again. Try again tomorrow.',
    },
    order_cancelled: { ar: 'أُلغي هذا الطلب، فلا تُرسل فاتورته.', en: 'This order was cancelled, so its invoice is not sent.' },
  },
  byStatus: {
    404: { ar: 'لم نجد هذا الطلب في حسابك.', en: 'We could not find this order in your account.' },
    '5xx': { ar: 'تعذّر إرسال الفاتورة. حاول مرة أخرى بعد قليل.', en: 'The invoice could not be sent. Try again shortly.' },
  },
};

/** Asks for the order's invoice again (#382): the address it is going to, or why it is not. */
export async function resendInvoice({ baseUrl, buildRequestInit }, orderId) {
  try {
    const response = await customerFetch(
      `${baseUrl}/api/customers/orders/${orderId}/invoice`,
      buildRequestInit({ method: 'POST' }),
    );
    const { data } = await readCustomerResponse(response, RESEND_INVOICE_COPY);
    return { ok: true, email: data.email };
  } catch (error) {
    console.error('resendInvoice: invoice request failed', { orderId, status: error?.status });
    return {
      ok: false,
      cancelled: error?.body?.code === 'order_cancelled',
      message: customerErrorMessage(error, RESEND_INVOICE_COPY),
    };
  }
}

const RETURN_WINDOW_ENDED = {
  ar: (date) => `انتهت مهلة الإرجاع (3 أيام) يوم ${date}.`,
  en: (date) => `The 3-day return period ended on ${date}.`,
};

/**
 * The line that replaces «طلب المرتجع» once the 3-day window ended (#297). `endsOn` is the
 * last day on the site calendar (YYYY-MM-DD, ADR 0040), so it is formatted as a UTC date.
 */
export function returnWindowEndedText(endsOn, lang) {
  const date = new Date(endsOn).toLocaleDateString(lang === 'en' ? 'en-US' : AR_LOCALE, {
    year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC',
  });
  return RETURN_WINDOW_ENDED[lang](date);
}

const RETURN_REQUEST_COPY = {
  byField: {
    order: { ar: 'يتاح طلب الإرجاع بعد تسليم الطلب.', en: 'Returns are available after delivery.' },
    return_window: { ar: 'انتهت مهلة الإرجاع (3 أيام بعد التسليم) لهذا الطلب.', en: 'The 3-day return period for this order has ended.' },
  },
  byStatus: {
    404: { ar: 'لم نجد هذا الطلب في حسابك.', en: 'We could not find this order in your account.' },
    409: { ar: 'لهذا الطلب طلب إرجاع مفتوح بالفعل، حدّث الصفحة لمتابعته.', en: 'This order already has an open return request. Refresh the page to follow it.' },
    422: { ar: 'تعذّر قبول أحد المنتجات المختارة، حدّث الصفحة وأعد الاختيار.', en: 'A selected product could not be accepted. Refresh the page and choose again.' },
  },
  fallback: { ar: 'تعذّر إرسال الطلب. حدّث الصفحة وحاول مرة أخرى.', en: 'The request could not be sent. Refresh the page and try again.' },
};

export async function submitReturnRequest({ baseUrl, buildRequestInit }, orderId, items) {
  try {
    const response = await customerFetch(
      `${baseUrl}/api/customers/orders/${orderId}/return-requests`,
      buildRequestInit({ method: 'POST', body: JSON.stringify({ items }) }),
    );
    const data = await readCustomerResponse(response, RETURN_REQUEST_COPY);
    const request = data?.data?.request;
    if (!request?.reference_code) throw new Error('Missing return reference');
    return { ok: true, request };
  } catch (error) {
    console.error('submitReturnRequest: return request failed', { orderId, status: error?.status });
    const endsOn = error?.body?.errors?.return_window ? error.body.return_window?.ends_on : null;
    if (endsOn) {
      // The window ended while the page was open: say when, and let the page close it.
      return {
        ok: false,
        message: returnWindowEndedText(endsOn, pageLanguage()),
        returnWindow: { ...error.body.return_window, open: false },
      };
    }
    return { ok: false, message: customerErrorMessage(error, RETURN_REQUEST_COPY) };
  }
}
