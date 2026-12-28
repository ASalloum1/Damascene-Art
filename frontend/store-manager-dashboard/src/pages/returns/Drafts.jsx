import { Trash2 } from 'lucide-react';
import { countWords } from '../../../../shared/countWords.mjs';
import { useDesk } from '../../../../shared/staff-orders/deskContext.js';
import EmptyState from '../../components/ui/EmptyState.jsx';
import Button from '../../components/ui/Button.jsx';
import { expiredOrderMessage, expiredSaleMessage } from '../returnVisit.js';
import styles from './register.module.css';

/** Inspections that were saved and not paid yet. */
export default function Drafts({ drafts, busy, onOpen, onDelete }) {
  const { t, english, date } = useDesk();
  if (!drafts.length) {
    return (
      <section className={styles.card}>
        <EmptyState title={t('لا توجد مسودات', 'No saved drafts')}
          description={t('ما تفحصه ولا تصرف مبلغه بعد يُحفظ هنا لتكمله لاحقاً.', 'An inspection you have not paid out yet is kept here to finish later.')} />
      </section>
    );
  }
  return (
    <section className={styles.card} aria-labelledby="drafts-heading">
      <header className={styles.head}><h3 id="drafts-heading">{t('مسودات بانتظار التأكيد', 'Drafts awaiting confirmation')}</h3></header>
      <ul className={styles.rows}>
        {drafts.map((draft) => {
          const number = draft.sale_number ?? draft.order_number;
          return (
            <li className={styles.row} key={(draft.sale_number ? 'pos-' : 'online-') + draft.id}>
              <div className={styles.words}>
                <strong><bdi dir="ltr">{number}</bdi></strong>
                <span>{countWords('piece', draft.items.length, english ? 'en' : 'ar')} · <bdi>{date(draft.created_at)}</bdi></span>
                {draft.return_expired_on ? (
                  <span className={styles.wrong}>{draft.sale_number ? expiredSaleMessage(t) : expiredOrderMessage(t, draft.return_expired_on)}</span>
                ) : null}
              </div>
              {/* Owner review 2026-12-20: delete first, icon only, then «فتح الفاتورة». */}
              <div className={styles.actions}>
                <button type="button" className={styles.delete} aria-label={t('حذف المسودة ', 'Delete draft ') + number} title={t('حذف المسودة', 'Delete draft')} disabled={busy} onClick={() => onDelete(draft)}>
                  <Trash2 size={18} strokeWidth={1.75} aria-hidden="true" />
                </button>
                <Button variant="outline" disabled={busy} aria-label={t('فتح الفاتورة ', 'Open invoice ') + number} onClick={() => onOpen(draft)}>
                  {t('فتح الفاتورة', 'Open invoice')}
                </Button>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
