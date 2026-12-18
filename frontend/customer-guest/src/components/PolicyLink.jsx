import { buildStorefrontUrl } from '../router/storefrontRoutes.js';
import styles from './PolicyLink.module.css';

export function PolicyLink({ page, onNavigate, children }) {
  return (
    <a
      href={buildStorefrontUrl(page)}
      className={styles.link}
      onClick={(event) => {
        if (!onNavigate || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        onNavigate(page);
      }}
    >
      {children}
    </a>
  );
}
