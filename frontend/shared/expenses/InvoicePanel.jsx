// One vendor invoice beside its list, for the managers and the admin: what is left, how it came to that, and what can be
// done with it. The page gives the buttons, because a manager pays and the admin corrects (#74).
import { useState } from 'react';
import { CircleAlert } from 'lucide-react';
import { tr } from '../reports/reportFormat.js';
import { formatCurrency } from '../staffCurrency.mjs';
import { dateTimeText, fullDateText } from '../staffDateTime.mjs';
import { storeDisplayName } from '../storeDisplayName.mjs';
import useNeighbours from '../useNeighbours.js';
import Badge from '../ui/Badge.jsx';
import Hint from '../ui/Hint.jsx';
import Modal from '../ui/Modal.jsx';
import RecordNav from '../ui/RecordNav.jsx';
import { entriesOf, isPaid, labelOf, STATUS, STATUS_BADGE } from './invoices.mjs';
import s from './expenses.module.css';

const ENTRY = { payment: ['دفعة للتاجر', 'Vendor payment'], discount: ['حسم', 'Discount'], note: ['ملاحظة استلام', 'Receipt note'] };
const STATUS_ENTRY = { on_hold: ['عُلّقت الفاتورة', 'Put on hold'], closed: ['أُغلقت الفاتورة', 'Closed'], open: ['أُعيد فتح الفاتورة', 'Reopened'] };

/**
 * @param {object} invoice
 * @param {Array<object>} invoices — the list it was opened from; ‹ and › step through it
 * @param {boolean} [withStore]
 * @param {boolean} [suspended] — a dialog of the page stands above it
 * @param {React.ReactNode} [footer]
 * @param {React.ReactNode} rule — what an entry does to the money, shown when somebody asks
 * @param {function} [entryEnd] — draws what stands under an entry: its corrections, and the admin's button
 */
export default function InvoicePanel({ invoice, invoices, english, withStore, suspended, footer, rule, entryEnd, onSelect, onClose }) {
  const say = tr(english);
  const place = useNeighbours(invoices, invoice.id);
  const entries = entriesOf(invoice);

  // The focus goes back to the button that opened the panel, and after ‹ or › or a press on the row to the row's own.
  const [opened] = useState(() => ({ id: invoice.id, by: document.activeElement }));
  const giveBack = () => (opened.id === invoice.id && opened.by !== document.body && opened.by?.isConnected
    ? opened.by
    : document.querySelector(`[data-invoice="${invoice.id}"]`) ?? true);

  const balance = (name, value, lead) => (
    <div role="group" aria-label={name} className={lead ? s.lead : undefined} data-quiet={Number(value) === 0 || undefined}>
      <span>{name}</span>
      <strong><bdi dir="ltr">{formatCurrency(value)}</bdi></strong>
    </div>
  );

  return (
    <Modal
      isOpen
      variant="sheet"
      testId="invoice-panel"
      suspended={suspended}
      onClose={onClose}
      finalFocus={giveBack}
      closeLabel={say('إغلاق', 'Close')}
      title={english ? <>Invoice from <bdi>{invoice.vendor.name}</bdi></> : <>فاتورة <bdi>{invoice.vendor.name}</bdi></>}
      subtitle={<><bdi dir="ltr">{invoice.invoice_number}</bdi>{withStore ? <> · <bdi>{storeDisplayName(invoice.store, english)}</bdi></> : null} · {say('استلام', 'Received')} {fullDateText(invoice.received_at)}</>}
      headerEnd={invoices.length > 1 ? (
        <RecordNav place={place} total={invoices.length} onSelect={(next) => onSelect(next.id)}
          previous={say('الفاتورة السابقة', 'Previous invoice')} next={say('الفاتورة التالية', 'Next invoice')} />
      ) : null}
      footer={footer}
    >
      <article className={s.panel} key={invoice.id}>
        <div className={s.balances}>
          {balance(say('المتبقي للتاجر', 'Still due'), invoice.remaining_amount, true)}
          {balance(say('إجمالي الفاتورة', 'Invoice total'), invoice.total_amount)}
          {balance(say('مدفوع للتاجر', 'Paid to vendor'), invoice.paid_amount)}
          {balance(say('الحسم', 'Discount'), invoice.discount_amount)}
        </div>
        <p className={s.state}><span>{say('حالة الفاتورة', 'Invoice status')}</span> <Badge variant={STATUS_BADGE[invoice.status]} text={labelOf(STATUS, invoice.status, english)} />{isPaid(invoice) ? <small>{say('مدفوعة بالكامل', 'Paid in full')}</small> : null}</p>
        {invoice.hold_reason ? <p className={s.hold}><CircleAlert size={16} strokeWidth={1.75} aria-hidden="true" /><span>{say('سبب التعليق:', 'Hold reason:')} <bdi>{invoice.hold_reason}</bdi></span></p> : null}

        <section className={s.part}>
          <h3>{say(`سجل الفاتورة (${entries.length})`, `Invoice history (${entries.length})`)} <Hint label={say('أثر القيود على النقد', 'What entries do to the cash')}>{rule}</Hint></h3>
          {entries.length ? (
            <ol className={s.entries}>
              {entries.map((entry) => (
                <li key={`${entry.kind}-${entry.id}`}>
                  <b>{say(...(entry.kind === 'status' ? STATUS_ENTRY[entry.status] ?? [entry.status, entry.status] : ENTRY[entry.kind]))}</b>
                  {entry.amount == null ? null : <strong><bdi dir="ltr">{formatCurrency(entry.amount)}</bdi></strong>}
                  {entry.kind === 'note' ? <p dir="auto">{entry.body}</p> : null}
                  <small>
                    <time dateTime={entry.at}>{dateTimeText(entry.at, english)}</time>
                    {entry.kind !== 'payment' && entry.reason ? <> · <bdi>{entry.reason}</bdi></> : null}
                    {entry.kind === 'payment' && entry.note ? <> · <bdi>{entry.note}</bdi></> : null}
                  </small>
                  {entry.kind === 'status' ? null : entryEnd?.(entry)}
                </li>
              ))}
            </ol>
          ) : <p className={s.none}>{say('لم يحدث شيء على هذه الفاتورة بعد.', 'Nothing has happened to this invoice yet.')}</p>}
        </section>
      </article>
    </Modal>
  );
}
