// The customer's orders for the #250 variants B and C: the same requests as
// MyOrdersPage (variant A), returning state so each variant writes its own copy.
// Unlike A, which shows any failed list request as an empty list, a failed
// request here is an error the customer can retry.
import { useCallback, useEffect, useRef, useState } from 'react';
import { customerFetch } from '../../../api/customerAuth.js';
import { useApi } from '../../../context/apiContext.js';

export const orderDate = (order) => order?.placed_at ?? order?.created_at;

/** @returns {{ status: 'loading' | 'error' | 'ready', orders: object[], reload: () => void }} */
export function useOrders() {
  const { baseUrl, buildRequestInit } = useApi();
  const [state, setState] = useState({ status: 'loading', orders: [] });
  const requestRef = useRef(null);

  const reload = useCallback(async () => {
    requestRef.current?.abort();
    const controller = new AbortController();
    requestRef.current = controller;
    setState((current) => ({ ...current, status: 'loading' }));
    try {
      const response = await customerFetch(
        `${baseUrl}/api/customers/orders`,
        buildRequestInit({ method: 'GET', signal: controller.signal }),
      );
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data = await response.json().catch(() => ({}));
      const list = Array.isArray(data?.data?.orders) ? data.data.orders : [];
      const sorted = list.toSorted(
        (a, b) => new Date(orderDate(b) ?? 0).getTime() - new Date(orderDate(a) ?? 0).getTime(),
      );
      if (!controller.signal.aborted) setState({ status: 'ready', orders: sorted });
    } catch (err) {
      if (controller.signal.aborted) return;
      console.error('useOrders.reload: orders request failed', err);
      setState({ status: 'error', orders: [] });
    }
  }, [baseUrl, buildRequestInit]);

  useEffect(() => {
    void reload();
    return () => requestRef.current?.abort();
  }, [reload]);

  return { ...state, reload };
}

/**
 * One order and its optional return request (POST /orders/:id/return-requests).
 * @returns {{ status: 'loading' | 'error' | 'missing' | 'ready', order: object | null, reload: () => void,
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
      const data = await response.json().catch(() => ({}));
      if (response.status === 404) {
        if (!controller.signal.aborted) setState({ status: 'missing', order: null });
        return;
      }
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const order = data?.data?.order ?? null;
      if (!controller.signal.aborted) setState({ status: order ? 'ready' : 'missing', order });
    } catch (err) {
      if (controller.signal.aborted) return;
      console.error(`useOrder.reload: order ${orderId} request failed`, err);
      setState({ status: 'error', order: null });
    }
  }, [baseUrl, buildRequestInit, orderId]);

  useEffect(() => {
    void reload();
    return () => requestRef.current?.abort();
  }, [reload]);

  const submitReturn = async (items) => {
    try {
      const response = await customerFetch(
        `${baseUrl}/api/customers/orders/${orderId}/return-requests`,
        buildRequestInit({ method: 'POST', body: JSON.stringify({ items }) }),
      );
      const data = await response.json().catch(() => ({}));
      if (!response.ok) return { ok: false, message: data?.message };
      const request = data?.data?.request;
      setState((current) => ({ ...current, order: { ...current.order, return_request: request } }));
      return { ok: true, request };
    } catch (err) {
      console.error(`useOrder.submitReturn: return request for order ${orderId} failed`, err);
      return { ok: false };
    }
  };

  return { ...state, reload, submitReturn };
}

export function stepDates(order) {
  return Object.fromEntries((order?.tracking_steps ?? []).filter((step) => step.date).map((step) => [step.key, step.date]));
}
