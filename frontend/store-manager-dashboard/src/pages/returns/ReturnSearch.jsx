import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { History, Search } from 'lucide-react';
import { useDesk } from '../../../../shared/staff-orders/deskContext.js';
import LoadFailure from '../../../../shared/LoadFailure.jsx';
import Hint from '../../../../shared/ui/Hint.jsx';
import Button from '../../components/ui/Button.jsx';
import { createScannerKeys } from '../../utils/scannerKeys.mjs';
import { readNumber } from '../../utils/returnNumber.mjs';
import { saleErrorText } from './saleErrors.js';
import styles from './ReturnSearch.module.css';

/**
 * One field for everything that finds a purchase: the number of an invoice or an order, a product's name, or a scan of
 * the receipt or of the piece itself.
 *
 * @param {string} typed
 * @param {React.ReactNode} [error] — why the number does not open; it stands under the field
 * @param {{ number: string, error: Error }} [failure] — an invoice that could not be loaded
 * @param {(number: { sale: string } | { order: string }) => void} onNumber
 * @param {() => boolean} onWords — opens the sale the typed words mean; false when no recent sale has them
 * @param {(code: string) => void} onProduct — a product's code was scanned
 * @param {() => void} [onRecent] — back to the recent sales, while a purchase is open
 */
export default function ReturnSearch({ typed, onType, busy, paused, error, failure, onNumber, onWords, onProduct, onRecent }) {
  const { t, showToast } = useDesk();
  const field = useRef(null);
  const [wrong, setWrong] = useState(null);
  const wrongText = {
    empty: t('أدخل الرقم.', 'Enter a number.'),
    broken: t('أدخل رقم فاتورة مثل POS-123.', 'Enter an invoice number such as POS-123.'),
    unknown: t('لا بيع بهذا الاسم في آخر 3 أيام. أدخل رقم الفاتورة أو الطلب.', 'No sale with this name in the last 3 days. Enter the invoice or order number.'),
  }[wrong];
  // The server knows the number and says no, or knows none: trying again changes nothing.
  const refused = failure?.error?.status >= 400 && failure.error.status < 500;
  const message = wrongText ?? error ?? (refused ? failure.error.status === 404
    ? t('لم نعثر على فاتورة بهذا الرقم. راجع الرقم وحاول مرة أخرى.', 'Invoice not found. Check the number and try again.')
    : saleErrorText(failure.error, t) : null);

  function type(value) {
    setWrong(null);
    onType(value);
  }

  function refuse(why) {
    setWrong(why);
    field.current?.focus();
  }

  function submit(event) {
    event.preventDefault();
    if (busy) return;
    const number = readNumber(typed);
    if (!typed.trim()) refuse('empty');
    else if (number?.broken) refuse('broken');
    else if (number) onNumber(number);
    else if (!onWords()) refuse('unknown');
  }

  const scan = useEffectEvent((kind, value) => {
    // In the refund window a scan is only kept away from its buttons.
    if (paused || busy) return;
    setWrong(null);
    const order = kind === 'other' && readNumber(value)?.order;
    if (kind === 'product') onProduct(value);
    else if (kind === 'sale') onNumber({ sale: value });
    else if (order) onNumber({ order });
    else showToast({ type: 'warning', message: t(`الرمز \u2068${value}\u2069 ليس لفاتورة ولا لمنتج من منتجاتنا.`, `The code \u2068${value}\u2069 is not an invoice or one of the store's products.`) });
  });
  // The next customer starts here. On a tablet this would only open the keyboard on the screen.
  const start = !onRecent;
  useEffect(() => {
    if (start && window.matchMedia('(hover: hover) and (pointer: fine)').matches) field.current?.focus({ preventScroll: true });
  }, [start]);
  useEffect(() => {
    const keys = createScannerKeys({
      onCode: (code) => scan('product', code),
      onInvoice: (number) => scan('sale', number),
      onOtherCode: (code) => scan('other', code),
    });
    document.addEventListener('keydown', keys, true);
    return () => document.removeEventListener('keydown', keys, true);
  }, []);

  return (
    <section className={styles.find} aria-label={t('إيجاد عملية الشراء', 'Find the purchase')}>
      <form className={styles.form} onSubmit={submit} noValidate role="search">
        <label className="visually-hidden" htmlFor="number">{t('رقم الطلب أو فاتورة بيع الفرع', 'Order or in-store invoice number')}</label>
        <div className={styles.box}>
          <Search size={18} strokeWidth={1.75} aria-hidden="true" />
          <input ref={field} id="number" name="invoice" dir="auto" autoComplete="off" spellCheck={false} value={typed} onChange={(event) => type(event.target.value)}
            placeholder={t('امسح الإيصال أو القطعة، أو اكتب الرقم أو اسم المنتج', 'Scan the receipt or the piece, or type the number or product')}
            aria-invalid={Boolean(message)} aria-describedby="lookup-status" />
        </div>
        <Button type="submit" variant={onRecent ? 'outline' : 'primary'} disabled={busy}>{busy ? t('جارٍ البحث…', 'Looking up…') : t('بحث', 'Search')}</Button>
        <Hint label={t('العميل بلا رقم طلب', 'Customer has no order number')}>
          <p>{t('اطلب من العميل فتح الطلب من حسابه أو إحضار الإيصال.', 'Ask the customer to open their order or bring the receipt.')}</p>
          <p>{t('وما بيع في الفرع خلال آخر 3 أيام تجده باسم المنتج أو بمسح رمزه.', 'What the branch sold in the last 3 days is found by the product name or its code.')}</p>
        </Hint>
        {onRecent ? <Button className={styles.recent} variant="ghost" icon={History} disabled={busy} onClick={onRecent}>{t('مبيعات آخر 3 أيام', 'Sales in the last 3 days')}</Button> : null}
      </form>
      <p id="lookup-status" className={styles.error} role={message ? 'alert' : 'status'}>{message}</p>
      {failure && !refused ? <LoadFailure inPanel compact title={t('تعذّر تحميل الفاتورة', 'Could not load the invoice')} cause={saleErrorText(failure.error, t)} onRetry={() => onNumber({ sale: failure.number }, failure.draft)} /> : null}
    </section>
  );
}
