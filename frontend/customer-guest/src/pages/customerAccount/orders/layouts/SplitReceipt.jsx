import styles from './SplitReceipt.module.css';

export function SplitReceipt({ products, summary }) {
  return (
    <div className={styles.columns}>
      <div className={styles.products}>{products}</div>
      <div className={styles.summary}>{summary}</div>
    </div>
  );
}
