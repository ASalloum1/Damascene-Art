import styles from './StatCard.module.css';

/** StatCard — one number with its name. The number leads; `trend` stands beside it when there is one. */
export default function StatCard({ label, value, subtitle, trend, trendUp }) {
  return (
    <div className={styles.card}>
      <span className={styles.label}>{label}</span>
      <span className={styles.value}>{value}</span>
      {trend !== undefined ? <span className={styles.trend} data-up={trendUp}>{trend}</span> : null}
      {subtitle ? <span className={styles.subtitle}>{subtitle}</span> : null}
    </div>
  );
}
