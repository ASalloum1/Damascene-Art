// Navy page header for both review screens. The owner asked on 2026-12-10 that it match the
// products page header, so it reuses that header's approved styles (#86) rather than copying them.
// The implementation session may lift this pair into one shared staff page header.
import { Clock3, Star } from 'lucide-react';
import hub from '../ProductsHubChrome.module.css';
import styles from './ReviewsPageHeader.module.css';

/** `attention` is the header's count text (reviews awaiting a decision); empty hides it. */
export default function ReviewsPageHeader({ title, subtitle, attention }) {
  return (
    <div className={hub.chrome}>
      <header className={hub.pageHeader}>
        <div className={hub.headerTitleBlock}>
          <div className={hub.headerIcon}><Star size={32} aria-hidden="true" /></div>
          <div>
            <h1 className={hub.pageTitle}>{title}</h1>
            {subtitle ? <p className={hub.pageSubtitle}>{subtitle}</p> : null}
          </div>
        </div>
        {attention ? (
          <div className={hub.headerActions}>
            <span className={styles.attention}><Clock3 size={15} aria-hidden="true" />{attention}</span>
          </div>
        ) : null}
      </header>
    </div>
  );
}
