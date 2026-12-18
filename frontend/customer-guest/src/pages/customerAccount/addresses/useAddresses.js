// «عناويني» data for the #250 variant B: the requests AddressesPage.jsx
// (variant A) makes, returned as state and codes so each variant words them.
import { useCallback, useEffect, useRef, useState } from 'react';
import { useApi } from '../../../context/apiContext.js';
import { customerErrorMessage, readCustomerResponse, refusedField } from '../../../utils/customerApi.js';
import { apiErrorMessage } from '../../../../../shared/apiErrorMessages.mjs';
import { ADDRESS_FIELDS, deleteAddress, saveAddress } from './addressApi.js';

export { ADDRESS_FIELDS };
export const EMPTY_ADDRESS = { country: '', city: '', street: '', zip_code: '' };

/** Every field is required (AddressController::store). { field: 'required' } for the empty ones. */
export function validateAddress(form) {
  return Object.fromEntries(ADDRESS_FIELDS.filter((field) => !String(form[field] ?? '').trim()).map((field) => [field, 'required']));
}

export function useAddresses(lang) {
  const api = useApi();
  const { baseUrl, buildRequestInit, customerFetch } = api;
  const [items, setItems] = useState([]);
  const [load, setLoad] = useState('loading');
  const [loadStatus, setLoadStatus] = useState(null);
  const requestRef = useRef(null);
  const loadedRef = useRef(false);

  const reload = useCallback(async () => {
    requestRef.current?.abort();
    const controller = new AbortController();
    requestRef.current = controller;
    setLoad('loading');
    try {
      const response = await customerFetch(`${baseUrl}/api/customers/addresses`, buildRequestInit({ method: 'GET', signal: controller.signal }));
      const data = await readCustomerResponse(response);
      if (controller.signal.aborted) return;
      setItems(data?.data?.addresses ?? []);
      loadedRef.current = true;
      setLoad('ready');
    } catch (err) {
      if (controller.signal.aborted) return;
      setLoadStatus(err instanceof TypeError ? 0 : err.status);
      setLoad('error');
    } finally {
      if (requestRef.current === controller) requestRef.current = null;
    }
  }, [baseUrl, buildRequestInit, customerFetch]);

  useEffect(() => {
    void reload();
    return () => requestRef.current?.abort();
  }, [reload]);

  const save = async (form, id) => {
    try {
      const saved = await saveAddress(api, form, id, lang);
      if (saved && loadedRef.current) {
        requestRef.current?.abort();
        requestRef.current = null;
        setItems((prev) => id == null ? [...prev, saved] : prev.map((item) => item.id === id ? saved : item));
      } else {
        await reload();
      }
      return { ok: true };
    } catch (err) {
      return { ok: false, field: refusedField(err, ADDRESS_FIELDS), message: customerErrorMessage(err, { lang }) };
    }
  };

  const remove = async (addressId) => {
    try {
      await deleteAddress(api, addressId, lang);
      return { ok: true };
    } catch (err) {
      return { ok: false, message: customerErrorMessage(err, { lang }) };
    }
  };

  const forget = (addressId) => {
    setItems((prev) => prev.filter((address) => address.id !== addressId));
  };

  const loadError = load === 'error' ? apiErrorMessage({ status: loadStatus }, { lang }) : '';
  return { items, load, loadError, reload, save, remove, forget };
}
