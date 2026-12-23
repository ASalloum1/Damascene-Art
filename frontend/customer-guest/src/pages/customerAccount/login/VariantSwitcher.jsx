import { VARIANTS, googleVariant } from './googleVariant.js';
import styles from './googleVariants.module.css';

export function VariantSwitcher() {
  if (!import.meta.env.DEV) return null;
  const current = googleVariant();
  const page = window.location.pathname;
  const other = page === '/login' ? '/register' : '/login';
  return (
    <nav className={styles.bar} dir="rtl" lang="ar" aria-label="أشكال الزر">
      {Object.entries(VARIANTS).map(([id, name]) => (
        <a key={id} href={`${page}?variant=${id}`} aria-current={id === current ? 'true' : undefined}>
          <bdi>{id.toUpperCase()}</bdi> {name}
        </a>
      ))}
      <a href={`${other}?variant=${current}`} className={styles.other}>
        {other === '/register' ? 'صفحة إنشاء الحساب' : 'صفحة الدخول'}
      </a>
    </nav>
  );
}
