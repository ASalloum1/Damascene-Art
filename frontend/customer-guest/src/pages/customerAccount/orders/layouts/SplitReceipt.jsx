import styles from './SplitReceipt.module.css';

/** `summaryLabel` names the summary card, which the keyboard can scroll when it is capped. */
export function SplitReceipt({ products, summary, summaryLabel }) {
  return (
    <div className={styles.columns}>
      <div className={styles.products}>{products}</div>
      <div className={styles.summary} role="group" aria-label={summaryLabel} tabIndex={0}>{summary}</div>
    </div>
  );
}
