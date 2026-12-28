// The admin's window for a new transfer, on the stock list and on the transfers page: it starts from the place that can
// send the most and changes nothing before the person confirms.
import { useState } from 'react';
import { transferStart } from '../../../../shared/placeStock.mjs';
import TransferCreateDialog from '../../../../shared/TransferCreateDialog.jsx';
import { transferFailure, transferSuccess } from '../../../../shared/transferFeedback.js';
import Button from '../../components/ui/Button.jsx';
import Modal from '../../components/ui/Modal.jsx';
import { useToast } from '../../components/ui/Toast.jsx';
import { createStockTransfer } from '../../api/adminApi.js';
import { resolveImageUrl } from '../../utils/imageUrl.js';
import styles from './StockTransfers.module.css';

/**
 * Mount it only while it is open.
 *
 * @param {{ locations, products, balances }} stock — from `fetchStockTransfers`
 * @param {number|null} [productId], [toId] — what is already known: the product and the place that needs it
 */
export default function NewTransfer({ stock, productId = null, toId = null, english, onClose, onCreated }) {
  const tx = (ar, en) => (english ? en : ar);
  const { showToast } = useToast();
  const { locations, products, balances } = stock;
  const [draft, setDraft] = useState(() => ({ ...transferStart(stock, productId, toId), productId: String(productId ?? ''), quantity: '1' }));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const source = locations.find((location) => String(location.id) === draft.sourceId);
  const destinations = locations.filter((location) => location.id !== source?.id);
  const destination = destinations.find((location) => String(location.id) === draft.destinationId);
  const product = products.find((item) => String(item.id) === draft.productId);
  const availableAt = (storeId, id) => balances.find((balance) => String(balance.store_id) === String(storeId) && String(balance.product_id) === String(id))?.available_quantity ?? 0;
  const available = product && source ? availableAt(source.id, product.id) : 0;

  function change(field, value) {
    setDraft((current) => {
      const next = { ...current, [field]: value };
      if (field === 'sourceId' && current.destinationId === value) {
        next.destinationId = String(locations.find((location) => String(location.id) !== value)?.id ?? '');
      }
      // The sender that stood there has none of the product just chosen: start again from the place that has.
      if (field === 'productId' && !availableAt(current.sourceId, value)) Object.assign(next, transferStart(stock, value, toId));
      return next;
    });
    setError('');
  }

  async function submit(event) {
    event.preventDefault();
    const count = Number(draft.quantity);
    if (!source || !destination || !product || !Number.isInteger(count) || count < 1 || count > available) {
      setError(tx('اختر موقعين مختلفين وكمية لا تتجاوز المتاح في موقع الإرسال.', 'Choose two different locations and a quantity within the sender\'s available stock.'));
      return;
    }
    setBusy(true);
    setError('');
    try {
      const { transfer } = await createStockTransfer({ from_store_id: source.id, to_store_id: destination.id, product_id: product.id, quantity: count });
      showToast({ type: 'success', message: transferSuccess(english, 'create', transfer) });
      onCreated(transfer);
      onClose();
    } catch (failure) {
      console.error('NewTransfer.submit: failed', { status: failure?.status, message: failure?.message });
      const message = transferFailure(failure, english, 'create');
      if (failure?.status === 422 || failure?.status === 409) setError(message);
      else showToast({ type: 'error', message });
      setBusy(false);
    }
  }

  return (
    <TransferCreateDialog
      Modal={Modal} Button={Button} onClose={onClose} english={english}
      products={products} imageFor={resolveImageUrl} selectedProduct={product}
      draft={draft} onChange={change}
      source={source} sources={locations} destinations={destinations}
      available={available} balances={balances.filter((balance) => balance.product_id === product?.id)}
      formId="admin-transfer-form" onSubmit={submit} busy={busy}
      error={error ? <p className={styles.alert} role="alert">{error}</p> : null}
    />
  );
}
