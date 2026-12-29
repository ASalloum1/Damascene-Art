import { useEffect, useRef } from 'react';
import { Check, Plus, Printer, Undo2 } from 'lucide-react';
import SalePaper from '../../../../shared/receipt/SalePaper.jsx';
import Button from '../../components/ui/Button.jsx';
import { generateQrCodeImage } from '../../utils/qrCodeImage.js';
import CashChange from './CashChange.jsx';
import EnterKey from './EnterKey.jsx';
import styles from './SaleReceipt.module.css';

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
          <Button size="lg" fullWidth icon={Plus} disabled={!onNewSale} onClick={onNewSale}>{english ? 'New sale' : 'بيع جديد'}<EnterKey /></Button>
          <Button variant="outline" size="lg" fullWidth icon={Printer} onClick={() => window.print()}>{english ? 'Print receipt' : 'طباعة الفاتورة'}</Button>
          <Button variant="ghost" size="lg" fullWidth icon={Undo2} onClick={onReturn}>{english ? 'Return from this sale' : 'إرجاع من هذا البيع'}</Button>
        </div>
      </div>
      <div className={styles.paperPlace}><SalePaper sale={sale} drawCode={generateQrCodeImage} english={english} /></div>
    </section>
  );
}
