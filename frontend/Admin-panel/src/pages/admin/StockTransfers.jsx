// The admin's transfers tab (#130, #243, #404): every place, the warehouse's own steps, and closing a shortage.
import { useEffect, useState } from 'react';
import { useAuthPreferences } from '../../../../shared/authPreferencesContext.js';
import TransfersWorkspace from '../../../../shared/TransfersWorkspace.jsx';
import { fetchFinishedTransfers, fetchStockTransfers, performStockTransferAction } from '../../api/adminApi.js';
import { useToast } from '../../components/ui/Toast.jsx';
import { resolveImageUrl } from '../../utils/imageUrl.js';
import NewTransfer from './NewTransfer.jsx';

const ADMIN = { admin: true };

export default function StockTransfersPage({ navigationOptions = {}, onFilterChange, transferProductId = null }) {
  const { showToast } = useToast();
  const { preferences } = useAuthPreferences();
  const english = preferences.language === 'en';
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [revision, setRevision] = useState(0);
  // «نقل بضاعة» of a product (#243) opens the window with that product, once the balances are in.
  const [creating, setCreating] = useState(() => (transferProductId === null ? null : { productId: Number(transferProductId) }));

  useEffect(() => {
    const controller = new AbortController();
    fetchStockTransfers({ signal: controller.signal })
      .then((result) => {
        if (controller.signal.aborted) return;
        setData(result);
        setError(null);
      })
      .catch((failure) => {
        if (controller.signal.aborted) return;
        console.error('StockTransfersPage: failed to load transfers', { status: failure?.status, message: failure?.message });
        setError(failure);
      });
    return () => controller.abort();
  }, [revision]);

  const refresh = () => setRevision((value) => value + 1);
  // Never another product in place of the one that was asked for: without a stock row the window stays closed.
  const known = creating && data && (creating.productId === null || data.products.some((product) => product.id === creating.productId));

  return (
    <TransfersWorkspace
      name="StockTransfersPage" headingId="stock-transfers-heading" english={english} viewer={ADMIN}
      data={data} loadFinished={fetchFinishedTransfers} error={error} refresh={refresh} perform={performStockTransferAction} showToast={showToast}
      navigationOptions={navigationOptions} onFilterChange={onFilterChange} imageFor={resolveImageUrl}
      onCreate={() => setCreating({ productId: null })} canCreate={Boolean(data?.products.length && data.locations.length)}
    >
      {known ? <NewTransfer stock={data} productId={creating.productId} english={english} onClose={() => setCreating(null)} onCreated={refresh} /> : null}
    </TransfersWorkspace>
  );
}
