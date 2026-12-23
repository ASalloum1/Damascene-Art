import styles from './PolicySection.module.css';

export function PolicySection({ icon: Icon, title, description }) {
  return (
    <div className={styles.container}>
      <div className={styles.titleRow}>
        {Icon ? <Icon size={20} className={styles.icon} /> : null}
        <h2 className={styles.title}>{title}</h2>
      </div>
      <p dir="auto" className={styles.description}>{description}</p>
    </div>
  );
}

export default PolicySection;
