import ProductLoadFailure from './ProductLoadFailure.jsx';
import styles from './inventoryTable.module.css';

// A refresh may leave the last successful response available. Its rows stay
// visible below the warning while a failed first load has no table at all.
export default function StockLoadState({ loaded, error, onRetry, english, transfers = false }) {
  if (error) {
    const title = transfers
      ? (english ? 'Could not load transfers and balances' : 'تعذّر تحميل التحويلات والأرصدة')
      : (english ? 'Could not load stock balances' : 'تعذّر تحميل أرصدة المخزون');
    return <ProductLoadFailure title={title} error={error} onRetry={onRetry} english={english} compact={loaded} />;
  }
  if (loaded) return null;
  return (
    <p className={styles.loading} role="status">
      {transfers
        ? (english ? 'Loading transfers and balances…' : 'جارٍ تحميل التحويلات والأرصدة…')
        : (english ? 'Loading inventory…' : 'جارٍ تحميل المخزون…')}
    </p>
  );
}
