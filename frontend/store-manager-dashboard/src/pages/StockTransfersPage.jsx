// The transfers tab of a branch and of the online store (#130, #404): what comes in and what goes out of one place.
import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuthPreferences } from '../../../shared/authPreferencesContext.js';
import TransferCreateDialog from '../../../shared/TransferCreateDialog.jsx';
import { transferFailure, transferSuccess } from '../../../shared/transferFeedback.js';
import TransfersWorkspace from '../../../shared/TransfersWorkspace.jsx';
import Button from '../components/ui/Button.jsx';
import Modal from '../components/ui/Modal.jsx';
import { useToast } from '../components/ui/toastContext.js';
import { useAuth } from '../context/AuthContext.jsx';
import DisabledBranchNotice from '../components/DisabledBranchNotice.jsx';
import { useBranchDisabled, useStoreManager, useStoreResource } from '../context/StoreManagerContext.jsx';
import { resolveImageUrl } from '../utils/imageUrl.js';
import styles from './StockTransfersPage.module.css';

export default function StockTransfersPage({ navigationOptions = {}, onFilterChange, transferProductId = null }) {
  const { user } = useAuth();
  const { preferences } = useAuthPreferences();
  const english = preferences.language === 'en';
  const tx = (ar, en) => (english ? en : ar);
  const { request } = useStoreManager();
  const disabled = useBranchDisabled();
  const { showToast } = useToast();
  const { data, error, refresh } = useStoreResource('transfers');
  const loadFinished = useCallback((query, signal) => request('finishedTransfers', query, signal), [request]);
  const [createOpen, setCreateOpen] = useState(false);
  const [draft, setDraft] = useState({ productId: '', destinationId: '', quantity: '1' });
  const [creating, setCreating] = useState(false);
  const [actionError, setActionError] = useState('');

  const products = data?.products ?? [];
  const balances = data?.balances ?? [];
  const currentLocation = data?.current_location;
  const destinations = (data?.locations ?? []).filter((location) => location.id !== currentLocation?.id);
  const selectedProduct = products.find((product) => String(product.id) === String(draft.productId));
  const selectedBalance = balances.find((balance) => balance.product_id === selectedProduct?.id);
  const availableToTransfer = Number(selectedBalance?.available_quantity ?? 0);
  const selectedDestination = destinations.find((location) => String(location.id) === String(draft.destinationId));

  // «نقل بضاعة» from a product's details (#86): open the window once, with that product chosen.
  const openedForProduct = useRef(null);
  useEffect(() => {
    if (transferProductId == null || !data || openedForProduct.current === transferProductId) return;
    openedForProduct.current = transferProductId;
    // A product this place holds no stock row for cannot be sent from here: leave the window closed rather than swap in another product.
    if (products.some((product) => product.id === transferProductId)) openCreate(transferProductId);
  });

  function openCreate(productId = null) {
    if (disabled) return;
    setDraft({
      productId: String(productId ?? ''),
      destinationId: String(destinations[0]?.id || ''),
      quantity: '1',
    });
    setCreateOpen(true);
    setActionError('');
  }

  async function createTransfer(event) {
    event.preventDefault();
    if (disabled) return;
    const count = Number(draft.quantity);
    if (!selectedProduct || !selectedDestination || !Number.isInteger(count) || count < 1 || count > availableToTransfer) {
      setActionError(tx('أدخل منتجًا ووجهة وكمية لا تتجاوز المتاح في موقعك.', 'Choose a product, a destination and a quantity within your available stock.'));
      return;
    }

    setCreating(true);
    setActionError('');
    try {
      const result = await request('createTransfer', {
        to_store_id: selectedDestination.id,
        product_id: selectedProduct.id,
        quantity: count,
      });
      showToast({ type: 'success', message: transferSuccess(english, 'create', result.transfer) });
      setCreateOpen(false);
      refresh();
    } catch (requestError) {
      console.error('StockTransfersPage.createTransfer: request failed', {
        status: requestError?.status,
        message: requestError?.message,
      });
      const message = transferFailure(requestError, english, 'create');
      if (requestError?.status === 422 || requestError?.status === 409) setActionError(message);
      else showToast({ type: 'error', message });
    } finally {
      setCreating(false);
    }
  }

  // The server names each step of a manager by itself.
  function perform(id, action, { quantity, idempotency_key: key }) {
    if (action === 'ship') return request('shipTransfer', id, key);
    if (action === 'receipt') return request('receiveTransfer', id, quantity, key);
    if (action === 'report-found') return request('reportFoundTransfer', id, quantity, key);
    return request('cancelTransfer', id, key);
  }

  function updateDraft(field, value) {
    setDraft((current) => ({ ...current, [field]: value }));
    setActionError('');
  }

  return (
    <TransfersWorkspace
      name="StockTransfersPage" headingId="transfers-heading" english={english} viewer={{ placeId: currentLocation?.id }} online={user?.role === 'online-manager'}
      data={data} loadFinished={loadFinished} error={error} refresh={refresh} perform={perform} showToast={showToast}
      navigationOptions={navigationOptions} onFilterChange={onFilterChange} imageFor={resolveImageUrl}
      onCreate={() => openCreate()} canCreate={Boolean(!disabled && products.length && destinations.length)}
      notice={disabled && !createOpen && <DisabledBranchNotice />}
    >
      {createOpen ? (
        <TransferCreateDialog
          refusal={disabled && <DisabledBranchNotice />}
          Modal={Modal} Button={Button} onClose={() => setCreateOpen(false)} english={english}
          products={products} imageFor={resolveImageUrl} selectedProduct={selectedProduct}
          draft={draft} onChange={updateDraft}
          source={currentLocation} destinations={destinations}
          available={availableToTransfer} balances={selectedBalance ? [{ ...selectedBalance, store_name: currentLocation?.name }] : []}
          formId="transfer-create-form" onSubmit={createTransfer} busy={creating}
          error={actionError ? <p className={styles.error} role="alert">{actionError}</p> : null}
        />
      ) : null}
    </TransfersWorkspace>
  );
}
