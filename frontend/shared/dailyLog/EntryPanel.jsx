// One entry of the daily log beside its list: the whole sale with its receipt to print, a return, an expense, a request
// or a movement of stock.
import { useId, useState } from 'react';
import { Image as ImageIcon, Pencil, Printer, ReceiptText } from 'lucide-react';
import CourierPayment from '../CourierPayment.jsx';
import { countWords } from '../countWords.mjs';
import { formatNum } from '../dailyWorkbenchHelpers.mjs';
import ImageLightbox from '../ImageLightbox.jsx';
import SalePaper from '../receipt/SalePaper.jsx';
import { tr } from '../reports/reportFormat.js';
import { statusLabel } from '../specialRequests/requestsModel.js';
import { formatCurrency } from '../staffCurrency.mjs';
import { fullDateText } from '../staffDateTime.mjs';
import useNeighbours from '../useNeighbours.js';
import Button from '../ui/Button.jsx';
import c from '../ui/controls.module.css';
import Modal from '../ui/Modal.jsx';
import RecordNav from '../ui/RecordNav.jsx';
import t from '../ui/table.module.css';
import { Way } from './EntriesTable.jsx';
import { isReturn, receiptOf } from './logModel.mjs';
import s from './dailyLog.module.css';

/* What the figure on top of the panel is. */
const LEAD = {
  pos_sale: ['المبلغ المقبوض', 'Collected'],
  online_sale: ['قيمة الطلب', 'Order total'],
  pos_return: ['المبلغ المُعاد للعميل', 'Refunded to the customer'],
  online_return: ['المبلغ المُعاد للعميل', 'Refunded to the customer'],
  expense: ['المبلغ المدفوع', 'Paid'],
  transfer_in: ['دخلت المخزون', 'Came into stock'],
  stock_intake: ['دخلت المخزون', 'Came into stock'],
  transfer_out: ['خرجت من المخزون', 'Left the stock'],
  refused_parcel: ['قطع الطرد', 'Pieces in the parcel'],
};
const CONDITIONS = { intact: ['سليمة', 'Intact'], damaged: ['تالفة', 'Damaged'], missing: ['ناقصة', 'Missing'] };

/**
 * @param {object} row — from logModel
 * @param {Array<object>} rows — the list it was opened from; ‹ and › step through it
 * @param {string} date — the day of the log
 * @param {string} storeName — the place's own name, for the receipt
 * @param {function} drawCode — the app's own `generateQrCodeImage`
 * @param {function} [onOpenOrder] — takes the order's id; for the roles that have the orders page
 * @param {function} [onCorrectCourier] — the admin corrects what the courier got
 */
export default function EntryPanel({ row, rows, date, storeName, english, drawCode, onSelect, onOpenOrder, onCorrectCourier, onClose }) {
  const say = tr(english);
  const place = useNeighbours(rows, row.id);
  const [preview, setPreview] = useState(null);

  // The focus goes back to the button that opened the panel. After ‹ or ›, or a press on a row, it goes to the row's own.
  const [opened] = useState(() => ({ id: row.id, by: document.activeElement }));
  const giveBack = () => (opened.id === row.id && opened.by !== document.body && opened.by?.isConnected
    ? opened.by
    : document.querySelector(`[data-entry="${CSS.escape(row.id)}"]`) ?? true);

  const lines = row.lines ?? (row.product_name ? [{ name: row.product_name, quantity: row.quantity, image_urls: row.image_urls }] : []);
  const sale = row.type === 'pos_sale';
  const canCorrect = onCorrectCourier && row.type === 'refused_parcel' && row.courier_paid != null;
  const canOpen = onOpenOrder && row.order_id;
  const facts = [
    [say('البيان', 'Description'), row.description, 'auto'],
    [row.second ? say('إلى', 'To') : say('من', 'From'), row.otherSite],
    [say('الحالة', 'Status'), row.status && statusLabel(row.status, english)],
    [say('المنفّذ', 'Recorded by'), row.actor],
    [say('الطلب', 'Order'), row.order_number, 'ltr'],
    [say('الفاتورة', 'Invoice'), row.invoice_number, 'ltr'],
    [say('المندوب', 'Courier'), row.courier_paid != null && <CourierPayment amount={row.courier_paid} t={say} />],
  ].filter(([, value]) => value);

  return (
    <>
      <Modal
        isOpen
        variant="sheet"
        testId="entry-panel"
        onClose={onClose}
        finalFocus={giveBack}
        lang={english ? 'en' : 'ar'}
        dir={english ? 'ltr' : 'rtl'}
        closeLabel={say('إغلاق', 'Close')}
        title={<><bdi>{row.kindName}</bdi> <bdi dir="ltr" className={s.number}>{row.reference}</bdi></>}
        subtitle={<><bdi>{row.location}</bdi> · <bdi dir="ltr">{fullDateText(date)}</bdi> · <bdi>{row.time}</bdi></>}
        headerEnd={rows.length > 1 ? (
          <RecordNav place={place} total={rows.length} onSelect={(next) => onSelect(next.id)}
            previous={say('الحركة السابقة', 'Previous entry')} next={say('الحركة التالية', 'Next entry')} />
        ) : null}
        footer={sale || canOpen || canCorrect ? (
          <>
            {canCorrect ? <Button variant="outline" icon={Pencil} aria-haspopup="dialog" onClick={() => onCorrectCourier(row)}>{say('تصحيح مبلغ المندوب', 'Correct courier payment')}</Button> : null}
            {canOpen ? <Button variant="outline" icon={ReceiptText} onClick={() => onOpenOrder(row.order_id)}>{say('فتح الطلب', 'Open the order')}</Button> : null}
            {sale ? <Button icon={Printer} onClick={() => window.print()}>{say('طباعة الفاتورة', 'Print receipt')}</Button> : null}
          </>
        ) : null}
      >
        <article className={s.entry} key={row.id}>
          {row.amount != null || row.quantity > 0 ? (
            <div className={s.lead}>
              <Way way={row.way}>{say(...(LEAD[row.type] ?? ['الكمية المطلوبة', 'Asked for']))}</Way>
              <strong>{isReturn(row.type) ? <bdi dir="ltr" className={s.returned}>{formatCurrency(-Number(row.amount))}</bdi> : row.amount != null ? <bdi dir="ltr">{formatCurrency(row.amount)}</bdi> : <bdi>{countWords('piece', row.quantity, english ? 'en' : 'ar')}</bdi>}</strong>
            </div>
          ) : null}
          {facts.length ? (
            <dl className={s.facts}>
              {facts.map(([name, value, dir]) => (
                <div key={name}>
                  <dt>{name}</dt>
                  <dd dir={dir === 'auto' ? 'auto' : undefined}>{dir === 'auto' ? value : <bdi dir={dir}>{value}</bdi>}</dd>
                </div>
              ))}
            </dl>
          ) : null}
          {lines.length ? <Lines row={row} lines={lines} english={english} say={say} onPreview={setPreview} /> : null}
          {sale ? (
            <div className={s.offscreen} aria-hidden="true"><SalePaper copy sale={receiptOf(row, storeName)} drawCode={drawCode} english={english} /></div>
          ) : null}
        </article>
      </Modal>
      {preview ? (
        <ImageLightbox title={<bdi>{preview.name}</bdi>} english={english} gallery={preview.gallery} activeIndex={preview.index}
          onIndexChange={(index) => setPreview({ ...preview, index })} onClose={() => setPreview(null)} />
      ) : null}
    </>
  );
}

/** The products of the entry, with the till's own prices and coupon where it was a sale in the store. */
function Lines({ row, lines, english, say, onPreview }) {
  const priced = lines.some((line) => line.line_total != null);
  const photos = lines.some((line) => line.image_urls?.length);
  const money = (amount) => <bdi dir="ltr">{formatCurrency(amount)}</bdi>;
  return (
    <section className={s.part}>
      <h3>{say('المنتجات', 'Products')}</h3>
      <div className={t.card}>
        <table className={`${t.table} ${s.lines}`} data-testid="entry-products">
          <thead>
            <tr>
              <th scope="col">{say('المنتج', 'Product')}</th>
              <th scope="col" className={t.end}>{say('الكمية', 'Units')}</th>
              {priced ? <th scope="col" className={t.end}>{say('السعر', 'Price')}</th> : null}
              {priced ? <th scope="col" className={t.end}>{say('المجموع', 'Total')}</th> : null}
            </tr>
          </thead>
          <tbody>
            {lines.map((line, index) => (
              <tr key={index}>
                <th scope="row"><Product line={line} withPhotos={photos} english={english} say={say} onPreview={onPreview} /></th>
                <td className={t.end}><bdi dir="ltr">{formatNum(line.quantity)}</bdi></td>
                {priced ? <td className={t.end}>{money(line.unit_price)}</td> : null}
                {priced ? <td className={t.end}>{money(line.line_total)}</td> : null}
              </tr>
            ))}
          </tbody>
          {/* Where the till took another sum than its lines add up to: a coupon, or a price agreed for the whole sale. */}
          {row.subtotal != null && Number(row.subtotal) !== Number(row.amount) ? (
            <tfoot className={s.coupon}>
              <tr><th scope="row" colSpan="3">{say('مجموع البنود', 'Subtotal')}</th><td className={t.end}>{money(row.subtotal)}</td></tr>
              {Number(row.coupon_discount) > 0 ? <tr><th scope="row" colSpan="3">{say('حسم الكوبون', 'Coupon discount')} <bdi dir="ltr">{row.coupon_code}</bdi></th><td className={t.end}>{money(-Number(row.coupon_discount))}</td></tr> : null}
              <tr><th scope="row" colSpan="3">{say('المبلغ المقبوض', 'Collected total')}</th><td className={t.end}>{money(row.amount)}</td></tr>
            </tfoot>
          ) : null}
        </table>
      </div>
    </section>
  );
}

/* The photos open from a button beside the name (#348). A line without photos keeps its place, so the names share one edge. */
function Product({ line, withPhotos, english, say, onPreview }) {
  const nameId = useId();
  const name = line.name || '—';
  const title = say('عرض صور المنتج', 'View product photos');
  return (
    <span className={s.product}>
      {line.image_urls?.length ? (
        <button type="button" className={`${c.icon} ${s.photos}`} aria-haspopup="dialog" aria-label={title} aria-describedby={nameId} title={title}
          onClick={() => onPreview({ name, index: 0, gallery: line.image_urls.map((url) => ({ url, alt: name })) })}>
          <ImageIcon size={18} strokeWidth={1.75} aria-hidden="true" />
        </button>
      ) : withPhotos ? <span className={s.noPhotos} /> : null}
      <span><bdi id={nameId}>{name}</bdi>{line.condition ? <> · {CONDITIONS[line.condition]?.[+english]}</> : null}</span>
    </span>
  );
}
