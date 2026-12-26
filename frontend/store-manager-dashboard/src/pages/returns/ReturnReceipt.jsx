import { useEffect, useRef } from 'react';
import { Check } from 'lucide-react';
import { countWords } from '../../../../shared/countWords.mjs';
import { useDesk } from '../../../../shared/staff-orders/deskContext.js';
import Button from '../../components/ui/Button.jsx';
import { isDecided } from '../returnVisit.js';
import Piece from './Piece.jsx';
import styles from './ReturnReceipt.module.css';

function Hint({ locked, saved, chosen, undecided }) {
  const { t } = useDesk();
  if (locked) return t('القرار مفتوح في نافذة ردّ المبلغ.', 'The decision is open in the refund window.');
  if (saved && chosen) return t('محفوظ في المسودات. أكّد الآن أو أكمله لاحقاً.', 'Saved in the drafts. Confirm now, or finish it later.');
  if (!chosen) return t('سجّل قرارك على كل قطعة أحضرها العميل.', 'Record a decision for each piece the customer brought.');
  if (!undecided) return t('كل القطع جاهزة.', 'All pieces are ready.');
  return t(
    `بقي استكمال ${undecided} من ${countWords('selectedPiece', chosen, 'ar', { afterPreposition: true })}.`,
    `${undecided} of ${chosen} pieces need a decision.`,
  );
}

/**
 * An opened invoice or order: its pieces, and under them what is decided so far and the button that goes on.
 *
 * @param {object[]} units — the pieces, each with its `value`, the answer so far
 * @param {React.ReactNode} facts — what the record says about itself, beside its number
 * @param {boolean} saved — a draft holds these decisions as they stand
 * @param {boolean} exact — the money under the pieces is all that will be paid, so it can be called the refund
 */
export default function ReturnReceipt({ order, facts, units, busy, locked, saved, toggleAll, toggle, update, commit, requestReasons, exact, children }) {
  const { t, money } = useDesk();
  const heading = useRef(null);
  const all = useRef(null);
  const open = units.filter((entry) => !entry.complete && !entry.closed);
  const chosen = open.filter((entry) => entry.value.selected);
  const decided = chosen.filter(isDecided);
  const cents = decided.reduce((sum, { value, amount }) => sum + (value.choice === 'accept' ? Math.round(Number(amount) * 100) : 0), 0);
  const everything = open.length > 0 && chosen.length === open.length;
  useEffect(() => { if (all.current) all.current.indeterminate = chosen.length > 0 && !everything; }, [chosen.length, everything]);
  // The reader hears which record opened, and Tab goes on to its pieces.
  useEffect(() => { heading.current?.focus({ preventScroll: true }); }, []);

  return (
    <section className={styles.receipt} aria-labelledby="return-title">
      <header className={styles.head}>
        <h3 id="return-title" ref={heading} tabIndex={-1}>
          {order.sale_number ? t('منتجات الفاتورة', 'Invoice products') : t('منتجات الطلب', 'Order products')} <bdi dir="ltr">{order.sale_number ?? order.order_number}</bdi>
        </h3>
        <p>{facts}</p>
      </header>
      {open.length ? <div className={styles.columns}>
        <label className={styles.all}>
          <input type="checkbox" ref={all} checked={everything} disabled={locked || busy} onChange={toggleAll} />
          {t('تحديد الكل', 'Select all')}
        </label>
        <span aria-hidden="true">{t('مبلغ الردّ', 'Refund amount')}</span>
      </div> : null}
      <div className={styles.pieces}>
        {units.map((entry, index) => <Piece key={entry.key} {...{ entry, index, locked, toggle, update, requestReasons }} />)}
      </div>
      {open.length ? <footer className={styles.decision}>
        <progress aria-label={t('اكتمال قرارات القطع', 'Inspection progress')} max={Math.max(1, chosen.length)} value={decided.length} />
        <div className={styles.state} role="status">
          <strong>{t(`القطع المختارة: ${chosen.length}، الجاهز: ${decided.length}`, `${chosen.length} selected, ${decided.length} ready`)}</strong>
          <span data-saved={(saved && !locked) || undefined}><Hint locked={locked} saved={saved} chosen={chosen.length} undecided={chosen.length - decided.length} /></span>
        </div>
        <p className={styles.sum}>
          <span>{exact ? t('المبلغ المُعاد للعميل', 'Refunded to customer') : t('قيمة القطع المقبولة', 'Accepted pieces value')}</span>
          <strong><bdi dir="ltr">{money(cents / 100)}</bdi></strong>
        </p>
        <Button size="lg" icon={Check} loading={busy} disabled={locked || !chosen.length || decided.length < chosen.length} onClick={commit}>
          {t('تأكيد القرار', 'Confirm decision')}
        </Button>
      </footer> : (
        <footer className={styles.decision}>
          <div className={styles.state} role="status">
            <strong>{units.every((entry) => entry.complete) ? t('أُرجعت كل القطع.', 'Every piece has been returned.') : t('لا قطعة يمكن إرجاعها الآن.', 'No piece can be returned now.')}</strong>
            {units.some((entry) => entry.complete) ? <span data-saved>{t('المبلغ المُعاد ووقته في السجل اليومي.', 'The refund and its time are in the daily log.')}</span> : null}
          </div>
        </footer>
      )}
      {children}
    </section>
  );
}
