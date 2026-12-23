import { PageLink } from './PageLink.jsx';
import styles from './PolicyLink.module.css';

/** A page link inside a sentence, underlined. */
export function PolicyLink({ className = styles.link, ...props }) {
  return <PageLink className={className} {...props} />;
}
