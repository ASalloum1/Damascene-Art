import { Diamond } from 'lucide-react';
import styles from './SectionHeader.module.css';

/** `as="h1"` when it is the page's own title; a section inside a page stays an h2. */
export function SectionHeader({ title, subtitle, light = false, align = 'center', as = 'h2' }) {
  const Heading = as;
  return (
    <div
      className={`${styles.container} ${styles[align]} ${light ? styles.light : ''}`}
    >
      <div className={styles.ornament}>
        <Diamond size={8} />
        <Diamond size={8} />
        <Diamond size={8} />
      </div>

      <Heading className={styles.title}>{title}</Heading>

      {subtitle ? <p className={styles.subtitle}>{subtitle}</p> : null}
    </div>
  );
}

export default SectionHeader;
