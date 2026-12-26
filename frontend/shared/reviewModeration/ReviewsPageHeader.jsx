import { Clock3 } from 'lucide-react';
import PageHead from '../staffShell/PageHead.jsx';
import styles from './ReviewsPageHeader.module.css';

/** `attention` is the header's count text (reviews awaiting a decision); empty hides it. */
export default function ReviewsPageHeader({ attention }) {
  return (
    <PageHead>
      {attention ? <span className={styles.attention}><Clock3 size={16} aria-hidden="true" />{attention}</span> : null}
    </PageHead>
  );
}
