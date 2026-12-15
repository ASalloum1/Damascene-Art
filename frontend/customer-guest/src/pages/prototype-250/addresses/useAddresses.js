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

export function useAddresses() {
  const { baseUrl, buildRequestInit } = useApi();
  const [items, setItems] = useState([]);
  const [load, setLoad] = useState('loading');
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

  const save = async (form, id) => {
    const path = id == null ? '/api/customers/addresses' : '/api/customers/addresses/' + id;
    try {
      const response = await customerFetch(baseUrl + path, buildRequestInit({
        method: id == null ? 'POST' : 'PUT',
        body: JSON.stringify(Object.fromEntries(ADDRESS_FIELDS.map((field) => [field, form[field].trim()]))),
      }));
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.message || `HTTP ${response.status}`);
      const saved = data?.data?.address;
      if (saved && loadedRef.current) {
        requestRef.current?.abort();
        requestRef.current = null;
        setItems((prev) => id == null ? [...prev, saved] : prev.map((item) => item.id === id ? saved : item));
      } else {
        await reload();
      }
      return { ok: true };
    } catch (err) {
      console.error('useAddresses.save: address save failed', { id, message: err?.message });
      return { ok: false, code: id == null ? 'addFailed' : 'editFailed' };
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

  return { items, load, reload, save, remove, forget };
}
