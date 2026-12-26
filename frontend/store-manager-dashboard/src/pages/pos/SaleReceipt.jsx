import { useEffect, useRef, useState } from 'react';
import { Check, Plus, Printer, Undo2 } from 'lucide-react';
import { dateTimeText } from '../../../../shared/staffDateTime.mjs';
import { STORE_NAME } from '../../../../shared/storeBrand.mjs';
import Button from '../../components/ui/Button.jsx';
import { formatCurrency } from '../../utils/formatters.js';
import { generateQrCodeImage } from '../../utils/qrCodeImage.js';
import CashChange from './CashChange.jsx';
import EnterKey from './EnterKey.jsx';
import { useReceiptPaper } from './useReceiptPaper.js';
import styles from './SaleReceipt.module.css';

/** The sale's number as a code. The till's scanner reads it and opens the return of this very sale. */
function NumberCode({ number }) {
  const [image, setImage] = useState('');
  useEffect(() => {
    let current = true;
    generateQrCodeImage(number, { pixelsPerModule: 6 }).then(({ dataUrl }) => { if (current) setImage(dataUrl); }, (error) => {
      console.error('SaleReceipt.NumberCode: failed', { name: error?.name });
    });
    return () => { current = false; };
  }, [number]);
  return image ? <img className={styles.code} src={image} alt="" /> : <span className={styles.code} />;
}

function Paper({ sale, english }) {
  const paper = useReceiptPaper();
  return (
    <article ref={paper} className={styles.paper} aria-label={english ? 'Confirmed sale receipt' : 'فاتورة البيع المؤكد'}>
      <header className={styles.head}>
        <div>
          <h2>{STORE_NAME}</h2>
          <p><bdi>{sale.store.name}</bdi></p>
        </div>
        <div className={styles.meta}>
          <strong>{english ? 'In-store sale receipt' : 'فاتورة بيع حضوري'}</strong>
          <span>{english ? `Number ${sale.sale_number}` : `رقم ${sale.sale_number}`}</span>
          <span>{dateTimeText(sale.confirmed_at, english)}</span>
        </div>
      </header>

      <div className={styles.lines}>
        {sale.items.map((line) => (
          <div className={styles.line} key={`${line.product_id}-${line.product_name}`}>
            <div>
              <strong><bdi>{line.product_name}</bdi></strong>
              <span>{line.quantity} × {formatCurrency(line.unit_price)}</span>
            </div>
            <strong>{formatCurrency(line.line_total)}</strong>
          </div>
        ))}
      </div>

      <div className={styles.sum}>
        <span>{english ? 'Subtotal' : 'مجموع البنود'}</span>
        <strong>{formatCurrency(sale.subtotal)}</strong>
      </div>
      {sale.coupon_code ? (
        <div className={styles.sum}>
          <span>{english ? 'Coupon discount' : 'حسم الكوبون'} <bdi dir="ltr">{sale.coupon_code}</bdi></span>
          <strong><bdi dir="ltr">−{formatCurrency(sale.coupon_discount)}</bdi></strong>
        </div>
      ) : null}
      <div className={styles.total}>
        <span>{english ? 'Collected total' : 'المبلغ المقبوض'}</span>
        <strong>{formatCurrency(sale.total)}</strong>
      </div>
      <footer className={styles.foot}>
        <NumberCode number={sale.sale_number} />
        <p>
          {english
            ? 'Products can be returned within 3 days at the same branch with this invoice.'
            : 'يمكن إرجاع المنتجات خلال 3 أيام في الفرع نفسه مع هذه الفاتورة'}
        </p>
        <p>{english ? 'Thank you for visiting' : 'شكراً لزيارتكم'}</p>
      </footer>
    </article>
  );
}

/**
 * The sale is done: what goes back to the customer, the way to the next customer, and the paper.
 *
 * @param {() => void} onReturn — opens the return of this sale
 * @param {boolean} keyboard — «بيع جديد» waits for Enter
 */
export default function SaleReceipt({ sale, cash, onCash, onNewSale, onReturn, keyboard, english }) {
  const next = useRef(null);
  useEffect(() => {
    if (!keyboard) return undefined;
    const focusNext = () => next.current?.querySelector('button')?.focus({ preventScroll: true });
    focusNext();
    window.addEventListener('afterprint', focusNext);
    return () => window.removeEventListener('afterprint', focusNext);
  }, [keyboard]);

  return (
    <section className={styles.receipt} aria-labelledby="confirmed-sale-title">
      <div className={styles.result}>
        <h2 id="confirmed-sale-title" role="status">
          <Check size={20} strokeWidth={2} aria-hidden="true" />
          {english ? `Sale ${sale.sale_number} confirmed` : `تم تثبيت البيع ${sale.sale_number}`}
        </h2>
        <CashChange total={Number(sale.total)} cash={cash} setCash={onCash} english={english} />
        <div className={styles.actions} ref={next}>
          <Button size="lg" fullWidth icon={Plus} onClick={onNewSale}>{english ? 'New sale' : 'بيع جديد'}<EnterKey /></Button>
          <Button variant="outline" size="lg" fullWidth icon={Printer} onClick={() => window.print()}>{english ? 'Print receipt' : 'طباعة الفاتورة'}</Button>
          <Button variant="ghost" size="lg" fullWidth icon={Undo2} onClick={onReturn}>{english ? 'Return from this sale' : 'إرجاع من هذا البيع'}</Button>
        </div>
      </div>
      <Paper sale={sale} english={english} />
    </section>
  );
}
