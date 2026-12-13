import { useState } from 'react';
import styles from './inventoryTable.module.css';

// A refresh may leave the last successful response available. Its rows stay
// visible below the warning while a failed first load has no table at all.
export default function StockLoadState({ loaded, error, onRetry, english, Button, transfers = false }) {
  const [retrying, setRetrying] = useState(null);
  const pending = error && retrying === error;
  if (!error && loaded) return null;
  if (error && !pending) {
    const message = transfers
      ? (english ? 'Could not load transfers and balances.' : 'تعذّر تحميل التحويلات والأرصدة.')
      : (english ? 'Unable to load stock balances.' : 'تعذّر تحميل أرصدة المخزون.');
    return (
      <div className={styles.loadError} role="alert">
        <span>{message}</span>
        <Button size="sm" variant="outline" onClick={() => { setRetrying(error); onRetry(); }}>
          {english ? 'Retry' : 'إعادة المحاولة'}
        </Button>
      </div>
    );
  }
  return (
    <p className={styles.loading} role="status">
      {transfers
        ? (english ? 'Loading transfers and balances...' : 'جارٍ تحميل التحويلات والأرصدة...')
        : (english ? 'Loading inventory...' : 'جارٍ تحميل المخزون...')}
    </p>
  );
}
