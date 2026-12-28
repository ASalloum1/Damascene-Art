import { Check } from 'lucide-react';
import { ProductPhoto } from '../../../../shared/staff-orders/ProductLine.jsx';
import { useDesk } from '../../../../shared/staff-orders/deskContext.js';
import { displayCategoryName } from '../../../../shared/displayCategoryName.mjs';
import { toLatinDecimal } from '../../../../shared/toLatinDigits.mjs';
import cash from '../pos/CashChange.module.css';
import { shareOf, wrongRefund } from '../returnVisit.js';
import styles from './Piece.module.css';

/**
 * One piece of the receipt on one line. A press on an answer takes the piece into the return and decides it, so the
 * answers say themselves what they do; nothing is answered before the press.
 */
export default function Piece({ entry, index, locked, toggle, update, requestReasons }) {
  const { t, money, english } = useDesk();
  const { key, line, unit, value, amount, complete, closed, request } = entry;
  const product = line.snapshot;
  const name = product.name + (line.quantity > 1 ? t('، القطعة ', ', piece ') + unit.unit_ordinal : '');
  const share = shareOf(unit);
  const details = typeof product.specifications === 'string' ? product.specifications : product.category && displayCategoryName(product.category, english);
  const over = complete || closed;
  const selected = Boolean(value.selected) && !over;
  const id = `unit-${index}`;
  const wrong = wrongRefund(entry);

  function decide(fields) {
    if (!value.selected) toggle(line, unit, true);
    update(key, { fulfills_visit_item_id: unit.open_promise_item_id ?? null, ...fields });
  }
  const accept = (condition) => decide({ condition, choice: 'accept', decision: condition === 'good' ? 'accepted_sellable' : 'accepted_damaged' });
  // The inspected condition of a rejected piece is recorded too. A piece already looked at keeps it.
  const reject = (condition) => decide({ condition: condition ?? (value.condition === 'promise' ? '' : value.condition ?? ''), choice: 'reject', decision: 'rejected' });

  const answers = [
    ['good', t('قبول: سليمة إلى المخزون', 'Accept: sellable, to stock'), value.choice === 'accept' && value.condition === 'good', () => accept('good')],
    ['damaged', t('قبول: تالفة إلى التالف', 'Accept: damaged, to damage'), value.choice === 'accept' && value.condition === 'damaged', () => accept('damaged')],
    ['reject', t('رفض الإرجاع', 'Reject return'), value.choice === 'reject', () => reject()],
    ...(!line.sale && !unit.open_promise_item_id ? [['promise', t('إحضار لاحقاً', 'Bring later'), value.condition === 'promise', () => decide({ condition: 'promise', choice: '', decision: 'promised' })]] : []),
  ];
  const conditions = [['good', t('سليمة', 'Sellable')], ['damaged', t('تالفة', 'Damaged')]];

  return (
    <article className={styles.piece} data-selected={selected} data-over={over || undefined}>
      <input type="checkbox" id={id} name={id} checked={selected} disabled={locked || over} onChange={(event) => toggle(line, unit, event.target.checked)} />
      <ProductPhoto item={product} />
      <div className={styles.words}>
        <h4><label htmlFor={id}><bdi>{name}</bdi></label></h4>
        <p>
          <span>{t('نصيب القطعة', 'Unit share')} <bdi dir="ltr">{money(share)}</bdi></span>
          {Number(unit.gross_unit_amount) === Number(share) ? null : <span>{t('السعر', 'Price')} <bdi dir="ltr">{money(unit.gross_unit_amount)}</bdi></span>}
          {line.quantity > 1 ? <span>{t(`من ${line.quantity} قطع`, `of ${line.quantity} pieces`)}</span> : null}
          {details ? <span><bdi>{details}</bdi></span> : product.code ? <span><bdi dir="ltr">{product.code}</bdi></span> : null}
          {unit.open_promise_item_id ? <span className={styles.promised}>{t('قطعة موعودة', 'Promised piece')}</span> : null}
          {request ? <span>{requestReasons[request.reason]} <bdi dir="auto">{request.note}</bdi></span> : null}
        </p>
      </div>
      {over ? (
        <p className={styles.over}>
          {complete ? <Check size={16} strokeWidth={1.75} aria-hidden="true" /> : null}
          {complete ? t('تم استلامها', 'Received') : t('انتهت مهلة إرجاعها', 'Return period ended')}
        </p>
      ) : (
        <>
          <div className={styles.answers} role="group" aria-label={t('القرار: ', 'Decision: ') + name}>
            {answers.map(([kind, text, on, press]) => (
              <button key={kind} type="button" className={styles.answer} data-kind={kind} aria-pressed={on} aria-label={`${text} ${name}`} disabled={locked} onClick={press}>
                {text}
              </button>
            ))}
          </div>
          <div className={styles.amount}>
            {selected && value.choice === 'accept' ? (<>
              <label htmlFor={`refund-${key}`}>{t('مبلغ الردّ', 'Refund amount')}</label>
              <span className={cash.money}>
                <small aria-hidden="true">$</small>
                <input id={`refund-${key}`} name={`refund-${key}`} type="text" inputMode="decimal" dir="ltr" autoComplete="off" value={amount} disabled={locked}
                  aria-label={t('مبلغ الردّ ', 'Refund amount ') + name} aria-invalid={wrong} aria-describedby={wrong ? `refund-${key}-wrong` : undefined}
                  onChange={(event) => update(key, { amount: toLatinDecimal(event.target.value) })} />
              </span>
            </>) : null}
          </div>
          {value.choice === 'reject' ? (
            <div className={styles.condition} role="group" aria-label={t('حالة القطعة المرفوضة: ', 'Condition of the rejected piece: ') + name}>
              <span>{t('حالة القطعة المرفوضة', 'Condition of the rejected piece')}</span>
              {conditions.map(([condition, text]) => (
                <button key={condition} type="button" className={styles.answer} aria-pressed={value.condition === condition} aria-label={`${text} ${name}`} disabled={locked} onClick={() => reject(condition)}>
                  {text}
                </button>
              ))}
            </div>
          ) : null}
          {wrong ? (
            <p className={styles.wrong} id={`refund-${key}-wrong`} role="status">
              {t('أدخل مبلغاً بين 0 ونصيب القطعة بمنزلتين عشريتين كحد أقصى.', 'Enter 0 through the unit share, with up to two decimals.')}
            </p>
          ) : null}
        </>
      )}
    </article>
  );
}
