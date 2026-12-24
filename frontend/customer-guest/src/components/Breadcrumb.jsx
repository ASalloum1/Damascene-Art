import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useAccountLanguage } from '../pages/customerAccount/format.js';
import { PageLink } from './PageLink.jsx';
import styles from './Breadcrumb.module.css';

export function Breadcrumb({ items = [], onNavigate }) {
  const { english } = useAccountLanguage();
  const Separator = english ? ChevronRight : ChevronLeft;
  return (
    <nav aria-label={english ? 'Breadcrumb' : 'مسار التنقل'} className={styles.container}>
      {items.map((item, index) => {
        const isLast = index === items.length - 1;

        return (
          <span key={item.pageId ?? item.label} className={styles.item}>
            {!isLast ? (
              <PageLink page={item.pageId} params={item.params} onNavigate={onNavigate} className={styles.link}>
                {item.isolate ? <bdi>{item.label}</bdi> : item.label}
              </PageLink>
            ) : (
              <span className={styles.current} aria-current="page">{item.isolate ? <bdi>{item.label}</bdi> : item.label}</span>
            )}

            {!isLast ? (
              <Separator size={12} className={styles.separator} aria-hidden="true" />
            ) : null}
          </span>
        );
      })}
    </nav>
  );
}

export default Breadcrumb;
