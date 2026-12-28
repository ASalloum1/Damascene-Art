// The receipt of an in-store sale as the till's 80 mm roll prints it: on the till, and again from the daily log.
import { useEffect, useState } from 'react';
import PrintLogo from '../brand/PrintLogo.jsx';
import { formatCurrency } from '../staffCurrency.mjs';
import { dateTimeText } from '../staffDateTime.mjs';
import { STORE_NAME } from '../storeBrand.mjs';
import { useReceiptPaper } from './useReceiptPaper.js';
import styles from './SalePaper.module.css';

/** The sale's number as a code. The till's scanner reads it and opens the return of this very sale. */
function NumberCode({ number, draw }) {
  const [image, setImage] = useState('');
  useEffect(() => {
    let current = true;
    draw(number, { pixelsPerModule: 6 }).then(({ dataUrl }) => { if (current) setImage(dataUrl); }, (error) => {
      console.error('SalePaper.NumberCode: failed', { name: error?.name });
    });
    return () => { current = false; };
  }, [number, draw]);
  return image ? <img className={styles.code} src={image} alt="" /> : <span className={styles.code} />;
}

/**
 * @param {object} sale — a sale as the till's API gives it
 * @param {function} drawCode — the app's own `generateQrCodeImage`
 * @param {boolean} [copy] — printed again after the sale, so the paper says that it is a copy (owner, 2026-12-27)
 */
export default function SalePaper({ sale, drawCode, copy = false, english }) {
  const paper = useReceiptPaper();
  const { name, phone, address, english_address: englishAddress } = sale.store;
  const where = (english && englishAddress) || address;
  return (
    <article ref={paper} className={styles.paper} aria-label={english ? 'Confirmed sale receipt' : 'فاتورة البيع المؤكد'}>
      <header className={styles.head}>
        <PrintLogo black className={styles.logo} aria-hidden="true" />
        <div>
          <h2>{STORE_NAME}</h2>
          <p><bdi>{name}</bdi></p>
          {where ? <p><bdi>{where}</bdi></p> : null}
          {phone ? <p><bdi dir="ltr">{phone}</bdi></p> : null}
        </div>
        <div className={styles.meta}>
          <strong>{english ? 'In-store sale receipt' : 'فاتورة بيع حضوري'}</strong>
          <span>{english ? `Number ${sale.sale_number}` : `رقم ${sale.sale_number}`}</span>
          {copy ? <strong>{english ? 'Copy' : 'نسخة'}</strong> : null}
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
        <NumberCode number={sale.sale_number} draw={drawCode} />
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
