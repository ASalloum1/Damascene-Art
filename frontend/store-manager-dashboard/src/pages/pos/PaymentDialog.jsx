import { useRef } from 'react';
import { Check } from 'lucide-react';
import { focusFirstInvalid } from '../../../../shared/focusFirstInvalid.mjs';
import { isMoneyAmount, moneyAmountMessage } from '../../../../shared/moneyAmount.mjs';
import { toLatinDecimal } from '../../../../shared/toLatinDigits.mjs';
import Button from '../../components/ui/Button.jsx';
import Modal from '../../components/ui/Modal.jsx';
import { formatCurrency } from '../../utils/formatters.js';
import { changeDue, lineSubtotal } from '../../utils/posTotals.mjs';
import CashChange from './CashChange.jsx';
import cashStyles from './CashChange.module.css';
import EnterKey from './EnterKey.jsx';
import styles from './PaymentDialog.module.css';

/** An agreed price or total. Empty means the catalog's. Enter goes on to the cash. */
function AgreedAmount({ id, value, onChange, onEnter, english, ...field }) {
  const wrong = value.trim() !== '' && !isMoneyAmount(value, { zero: true });
  return (
    <>
      <span className={cashStyles.money}>
        <small aria-hidden="true">$</small>
        <input id={id} type="text" dir="ltr" inputMode="decimal" autoComplete="off" value={value} aria-invalid={wrong}
          aria-describedby={wrong ? `${id}-wrong` : undefined} onChange={(event) => onChange(toLatinDecimal(event.target.value))}
          onKeyDown={(event) => { if (event.key === 'Enter' && !event.nativeEvent.isComposing) { event.preventDefault(); onEnter(); } }} {...field} />
      </span>
      {wrong ? <span className={styles.wrong} id={`${id}-wrong`} role="alert">{moneyAmountMessage(english, { zero: true })}</span> : null}
    </>
  );
}

/**
 * The last look at the invoice before the sale: the agreed prices, the money the customer gave and what goes back.
 *
 * @param {{ subtotal: number, total: number }} totals
 * @param {(productId: number, unitPrice: string) => void} onPrice
 * @param {boolean} phone — one column, and the money comes first
 * @param {boolean} keyboard — the typing starts in the cash field; without a keyboard that would only open the one on the screen
 */
export default function PaymentDialog({ isOpen, refusal, lines, coupon, totals, agreedTotal, onAgreedTotal, cash, onCash, onPrice, onClose, onConfirm, confirming, keyboard, phone, finalFocus, english, theme }) {
  const content = useRef(null);
  const cashField = useRef(null);
  const toCash = () => cashField.current?.focus();

  function confirm() {
    if (refusal) return;
    if (content.current?.querySelector('[aria-invalid="true"]')) focusFirstInvalid(content);
    else onConfirm();
  }

  // Money that is not enough yet never ends a sale by itself.
  function enterInCash(event) {
    event.preventDefault();
    if (!confirming && (cash.trim() === '' || changeDue(cash, totals.total) >= 0)) confirm();
  }

  const items = (
    <section className={styles.items} aria-label={english ? 'Invoice items' : 'بنود الفاتورة'}>
      <div className={styles.head} aria-hidden="true">
        <span>{english ? 'Product' : 'المنتج'}</span>
        {coupon ? null : <span>{english ? 'Agreed unit price' : 'سعر متفق عليه للقطعة'}</span>}
        <span>{english ? 'Total' : 'المجموع'}</span>
      </div>
      <ul>
        {lines.map((line) => (
          <li className={styles.line} key={line.product.id} data-plain={coupon ? '' : undefined}>
            <div className={styles.words}>
              <strong><bdi>{line.product.name}</bdi></strong>
              <span><bdi dir="ltr">{line.quantity} × {formatCurrency(line.product.price)}</bdi></span>
            </div>
            {coupon ? null : <div className={styles.price}>
              <AgreedAmount id={`agreed-price-${line.product.id}`} english={english} value={line.unitPrice} onEnter={toCash}
                onChange={(value) => onPrice(line.product.id, value)} placeholder={english ? 'Catalog' : 'كما هو'}
                aria-label={english ? `Agreed unit price for ${line.product.name}` : `سعر البيع المتفق عليه لـ ${line.product.name}`} />
            </div>}
            <strong className={styles.lineTotal}><bdi dir="ltr">{formatCurrency(lineSubtotal(line))}</bdi></strong>
          </li>
        ))}
      </ul>
    </section>
  );
  const settle = (
    <section className={styles.settle} aria-label={english ? 'Invoice total' : 'إجمالي الفاتورة'}>
      <div className={styles.total}>
        <span>{english ? 'Final total' : 'الإجمالي النهائي'}</span>
        <strong><bdi dir="ltr">{formatCurrency(totals.total)}</bdi></strong>
        {totals.total === totals.subtotal ? null : <small>
          {english ? 'Items' : 'مجموع البنود'} <bdi dir="ltr">{formatCurrency(totals.subtotal)}</bdi>
          {coupon ? <> · {english ? 'coupon' : 'كوبون'} <bdi dir="ltr">{coupon.code}</bdi></> : null}
        </small>}
      </div>
      {coupon ? null : <div className={styles.agreed}>
        <span><label htmlFor="agreed-invoice-total">{english ? 'Agreed invoice total' : 'الإجمالي المتفق عليه'}</label> <small>({english ? 'optional' : 'اختياري'})</small></span>
        <AgreedAmount id="agreed-invoice-total" english={english} value={agreedTotal} onChange={onAgreedTotal} onEnter={toCash}
          placeholder={english ? 'Unchanged' : 'كما هو'} />
        {totals.total > totals.subtotal ? <span className={styles.above} role="status">{english ? 'Above the items by' : 'أعلى من مجموع البنود بـ'} <bdi dir="ltr">{formatCurrency(Math.round((totals.total - totals.subtotal) * 100) / 100)}</bdi></span> : null}
      </div>}
      <CashChange total={totals.total} cash={cash} setCash={onCash} english={english} field={cashField} onEnter={enterInCash} />
    </section>
  );

  return (
    <Modal
      isOpen={isOpen}
      onClose={confirming ? undefined : onClose}
      title={english ? 'Review invoice prices' : 'مراجعة أسعار الفاتورة'}
      size="xl"
      theme={theme}
      closeLabel={english ? 'Close' : 'إغلاق'}
      closeOnBackdrop={false}
      initialFocus={keyboard ? cashField : undefined}
      finalFocus={finalFocus}
      footer={(
        <div className={styles.actions}>
          <Button variant="ghost" size="lg" onClick={onClose} disabled={confirming}>{english ? 'Back to editing' : 'العودة للتعديل'}</Button>
          <Button size="lg" icon={Check} disabled={Boolean(refusal)} onClick={confirm} loading={confirming}>{english ? 'Confirm sale' : 'تثبيت البيع'}<EnterKey /></Button>
        </div>
      )}
    >
      {refusal}
      <div ref={content} className={styles.content}>
        {phone ? <>{settle}{items}</> : <>{items}{settle}</>}
      </div>
    </Modal>
  );
}
