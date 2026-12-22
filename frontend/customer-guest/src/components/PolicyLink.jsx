import { buildStorefrontUrl } from '../router/storefrontRoutes.js';
import styles from './PolicyLink.module.css';

export function PolicyLink({ page, params, onNavigate, children, className = styles.link }) {
  return (
    <a
      href={buildStorefrontUrl(page, params)}
      className={className}
      onClick={(event) => {
        if (!onNavigate || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        onNavigate(page, params);
      }}
    >
      {children}
    </a>
  );
}
