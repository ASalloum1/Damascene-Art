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
  const { t, english, showToast, query } = useDesk();
  const open = query.open;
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
        if (!controller.signal.aborted) setState({ open, parcels: data?.parcels ?? [], loading: false, error: false });
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        console.error('useRefusedParcels.load', { status: err.status });
        setState((old) => ({ ...old, open, loading: false, error: true }));
      });
    return () => controller.abort();
  }, [request, version, open]);

  const receive = useCallback(
    async (refusalId, receipt) => {
      setPending(true);
      try {
        const data = await request('receiveRefusedParcel', refusalId, receipt);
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

  // A notification may select a parcel that arrived after this desk was opened: it is awaited. A known one opens at once.
  const awaited = open && state.open !== open && !state.parcels.some((parcel) => String(parcel.id) === open);
  return { ...state, loading: state.loading || Boolean(awaited), pending, receive, reload };
}
