import styles from './TruncatedValue.module.css';

// The row positions this inline box. The text inside chooses which end to clip.
export default function TruncatedValue({ children, dir }) {
  return <bdi className={styles.value} dir={dir}>{children}</bdi>;
}
