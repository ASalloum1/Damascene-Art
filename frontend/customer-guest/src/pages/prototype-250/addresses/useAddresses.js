// «عناويني» data for the #250 variant B: the requests AddressesPage.jsx
// (variant A) makes, returned as state and codes so each variant words them.
import { useCallback, useEffect, useRef, useState } from 'react';
import { customerFetch } from '../../../api/customerAuth.js';
import { useApi } from '../../../context/apiContext.js';

export const ADDRESS_FIELDS = ['country', 'city', 'street', 'zip_code'];
export const EMPTY_ADDRESS = { country: '', city: '', street: '', zip_code: '' };

/** Every field is required (AddressController::store). { field: 'required' } for the empty ones. */
export function validateAddress(form) {
  return Object.fromEntries(ADDRESS_FIELDS.filter((field) => !String(form[field] ?? '').trim()).map((field) => [field, 'required']));
}

/**
 * The customer's addresses. `load`: 'loading' | 'ready' | 'error'. `add` and `remove`
 * resolve { ok: true } or { ok: false, code: 'addFailed' | 'deleteFailed', message }.
 * `remove` leaves the row in place so the page can animate it out, then calls `forget`.
 * `editLocally` changes a row in this tab only: there is no update route yet (#253).
 */
export function useAddresses() {
  const { baseUrl, buildRequestInit } = useApi();
  const [items, setItems] = useState([]);
  const [load, setLoad] = useState('loading');
  const [editedIds, setEditedIds] = useState(() => new Set());
  const requestRef = useRef(null);
  const loadedRef = useRef(false);

  const reload = useCallback(async () => {
    requestRef.current?.abort();
    const controller = new AbortController();
    requestRef.current = controller;
    setLoad('loading');
    try {
      const response = await customerFetch(`${baseUrl}/api/customers/addresses`, buildRequestInit({ method: 'GET', signal: controller.signal }));
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.message || `HTTP ${response.status}`);
      if (controller.signal.aborted) return;
      setItems(data?.data?.addresses ?? []);
      loadedRef.current = true;
      setLoad('ready');
    } catch (err) {
      if (controller.signal.aborted) return;
      console.error('useAddresses.reload: addresses request failed', err?.message);
      setLoad('error');
    } finally {
      if (requestRef.current === controller) requestRef.current = null;
    }
  }, [baseUrl, buildRequestInit]);

  useEffect(() => {
    void reload();
    return () => requestRef.current?.abort();
  }, [reload]);

  const add = async (form) => {
    try {
      const response = await customerFetch(`${baseUrl}/api/customers/addresses`, buildRequestInit({
        method: 'POST',
        body: JSON.stringify(Object.fromEntries(ADDRESS_FIELDS.map((field) => [field, form[field].trim()]))),
      }));
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.message || `HTTP ${response.status}`);
      const created = data?.data?.address;
      if (created && loadedRef.current) {
        requestRef.current?.abort();
        requestRef.current = null;
        setItems((prev) => [...prev, created]);
      } else {
        await reload();
      }
      return { ok: true };
    } catch (err) {
      console.error('useAddresses.add: address creation failed', err?.message);
      return { ok: false, code: 'addFailed' };
    }
  };

  const remove = async (addressId) => {
    try {
      const response = await customerFetch(`${baseUrl}/api/customers/addresses/delete`, buildRequestInit({
        method: 'POST',
        body: JSON.stringify({ address_id: addressId }),
      }));
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.message || `HTTP ${response.status}`);
      return { ok: true };
    } catch (err) {
      console.error('useAddresses.remove: address deletion failed', { addressId, message: err?.message });
      return { ok: false, code: 'deleteFailed' };
    }
  };

  const forget = (addressId) => {
    setItems((prev) => prev.filter((address) => address.id !== addressId));
  };

  /** PROTOTYPE ONLY: no update route exists, so the change lives in this tab until reload. */
  const editLocally = (addressId, values) => {
    setItems((prev) => prev.map((address) => (address.id === addressId ? { ...address, ...values } : address)));
    setEditedIds((prev) => new Set(prev).add(addressId));
  };

  return { items, load, reload, add, remove, forget, editLocally, editedIds };
}
