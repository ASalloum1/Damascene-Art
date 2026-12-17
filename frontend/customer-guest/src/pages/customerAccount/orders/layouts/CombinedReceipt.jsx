import styles from './CombinedReceipt.module.css';

export function CombinedReceipt({ products, summary }) {
  return (
    <div className={styles.receipt}>
      {products}
      {summary}
    </div>
  );
}
