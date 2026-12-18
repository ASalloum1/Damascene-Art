import { useCallback, useEffect, useState } from 'react';
import { apiErrorMessage } from '../../../shared/apiErrorMessages.mjs';
import { useDesk } from '../../../shared/staff-orders/deskContext.js';
import { useStoreManager } from '../context/StoreManagerContext.jsx';

/**
 * Refused parcels for the signed-in location (#302): the online manager gets every parcel,
 * a branch manager only those sent to its branch. `receive` confirms one inspection.
 */
export default function useRefusedParcels() {
  const { request } = useStoreManager();
  const { t, english, showToast } = useDesk();
  const [state, setState] = useState({ parcels: [], loading: true, error: false });
  const [version, setVersion] = useState(0);
  const [pending, setPending] = useState(false);
  const reload = useCallback(() => {
    setState((old) => ({ ...old, loading: true, error: false }));
    setVersion((v) => v + 1);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    request('refusedParcels', controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) setState({ parcels: data?.parcels ?? [], loading: false, error: false });
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        console.error('useRefusedParcels.load', { status: err.status });
        setState((old) => ({ ...old, loading: false, error: true }));
      });
    return () => controller.abort();
  }, [request, version]);

  const receive = useCallback(
    async (refusalId, units) => {
      setPending(true);
      try {
        const data = await request('receiveRefusedParcel', refusalId, units);
        setState((old) => ({
          ...old,
          parcels: old.parcels.map((parcel) => (parcel.id === data.parcel.id ? data.parcel : parcel)),
        }));
        showToast({ type: 'success', message: t('تم استلام الطرد وتسجيل الفحص.', 'Parcel received and inspected.') });
        return true;
      } catch (err) {
        console.error('useRefusedParcels.receive', { refusalId, status: err.status });
        showToast({ type: 'error', message: apiErrorMessage(err, { lang: english ? 'en' : 'ar' }) });
        if (err.status === 404 || err.status === 409) reload();
        return false;
      } finally {
        setPending(false);
      }
    },
    [request, showToast, t, english, reload],
  );

  return { ...state, pending, receive, reload };
}
